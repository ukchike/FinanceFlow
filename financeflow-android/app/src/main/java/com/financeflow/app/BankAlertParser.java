package com.financeflow.app;

import java.util.ArrayList;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Pure parser: no Android dependencies. Detections are suggestions, never posted payments. */
public final class BankAlertParser {
    private static final Pattern MONEY = Pattern.compile(
        "(\\bNGN|₦|\\bN(?=\\s?[0-9])|\\bUSD|US\\$|\\$|\\bEUR|€|\\bGBP|£)\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)(?![0-9A-Za-z]|[.,][0-9])", Pattern.CASE_INSENSITIVE);
    // "5,000.00 NGN" / "5000 naira"
    private static final Pattern MONEY_AFTER = Pattern.compile(
        "(?<![0-9.,A-Za-z])([0-9][0-9,]*(?:\\.[0-9]+)?)\\s*(NGN|naira)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern VALID = Pattern.compile("(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\\.[0-9]{1,2})?");
    private static final Pattern CREDIT = Pattern.compile("\\b(?:credited|credit alert|credit|inflow|deposit(?:ed)?|received|money in|reversal|reversed|refund(?:ed)?|sent you|paid you|transferred to you)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern CR = Pattern.compile("(?<![A-Za-z])(?:CR|Cr)(?![A-Za-z])");
    private static final Pattern DR = Pattern.compile("(?<![A-Za-z])(?:DR|Dr)(?![A-Za-z.])");
    private static final Pattern DEBIT = Pattern.compile("\\b(?:debited|debit alert|debit|purchase[ds]?|withdrawn|withdrawal|sent(?! you)|outflow|paid(?! you)|payment|money out|transferred(?! to you)|transfer to|spent|charged|deducted|airtime|bill)\\b", Pattern.CASE_INSENSITIVE);
    // "Avail Bal: NGN25,000.00 CR" — CR/DR there describes the balance, not this transaction.
    private static final Pattern BAL_SEGMENT = Pattern.compile("\\b(?:avail(?:able)?\\.?\\s*bal(?:ance)?|avl\\.?\\s*bal|ledger\\s*bal(?:ance)?|clr\\s*bal|bal(?:ance)?)\\b\\s*[:=.-]?\\s*(?:NGN|₦|N)?\\s*-?[0-9][0-9,]*(?:\\.[0-9]+)?\\s*(?:CR|DR)?", Pattern.CASE_INSENSITIVE);
    // Adverts that mention money but are not transactions ("get a loan of up to NGN500,000 credited").
    private static final Pattern PROMO = Pattern.compile("\\b(?:loan offer|get a loan|loans? of up to|up to|win|winner|won|chance|promo|promotion|bonus|cashback|reward|eligible|qualif\\w*|apply now|offer|stand a chance|giveaway|discount)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern REAL = Pattern.compile("\\b(?:bal|balance|avail\\w*|ref|reference|session|acct|a/c)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern CONTEXT = Pattern.compile("\\b(?:credited|debited|credit|debit|transaction|transfer|withdrawal|withdrawn|deposit|acct|account|purchase|payment|received|sent|paid|pos|atm|inflow|outflow)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern BALANCE = Pattern.compile("\\b(?:balance|bal|available|ledger balance)\\b\\s*[:=]?\\s*$", Pattern.CASE_INSENSITIVE);
    private static final Pattern REFERENCE = Pattern.compile("\\b(?:reference|ref|session id|transaction id)\\s*[:#=-]?\\s*([A-Za-z0-9_-]{4,80})", Pattern.CASE_INSENSITIVE);

    public static final class Result {
        public final double amount;
        public final String type, reference, currency;
        public final boolean amountUncertain;
        Result(double amount, String type, String reference, String currency, boolean uncertain) {
            this.amount=amount; this.type=type; this.reference=reference; this.currency=currency; this.amountUncertain=uncertain;
        }
    }

    public static Result parse(String text) {
        if(text==null || !CONTEXT.matcher(text).find())return null;
        if(PROMO.matcher(text).find() && !REAL.matcher(text).find())return null;
        Matcher matcher=MONEY.matcher(text);
        ArrayList<Double> values=new ArrayList<>();ArrayList<Integer> amountAts=new ArrayList<>();String currency="";int firstAmountAt=-1;
        while(matcher.find()) {
            String raw=matcher.group(2);
            if(!VALID.matcher(raw).matches())continue;
            String before=text.substring(Math.max(0,matcher.start()-50),matcher.start());
            if(BALANCE.matcher(before).find())continue;
            double amount;
            try {amount=Double.parseDouble(raw.replace(",",""));}catch(NumberFormatException e){continue;}
            if((Double.isNaN(amount)||Double.isInfinite(amount))||amount<=0)continue;
            String label=matcher.group(1).toUpperCase();String code=label.equals("₦")||label.equals("NGN")||label.equals("N")?"NGN":label.equals("€")||label.equals("EUR")?"EUR":label.equals("£")||label.equals("GBP")?"GBP":"USD";
            if(!currency.isEmpty()&&!currency.equals(code))return null;currency=code;
            if(firstAmountAt<0)firstAmountAt=matcher.start();amountAts.add(matcher.start());
            if(!values.contains(amount))values.add(amount);
        }
        Matcher after=MONEY_AFTER.matcher(text);
        while(after.find()) {
            String raw=after.group(1);
            if(!VALID.matcher(raw).matches())continue;
            String before=text.substring(Math.max(0,after.start()-50),after.start());
            if(BALANCE.matcher(before).find())continue;
            double amount;
            try {amount=Double.parseDouble(raw.replace(",",""));}catch(NumberFormatException e){continue;}
            if(amount<=0||Double.isInfinite(amount))continue;
            if(!currency.isEmpty()&&!currency.equals("NGN"))return null;currency="NGN";
            if(firstAmountAt<0)firstAmountAt=after.start();amountAts.add(after.start());
            if(!values.contains(amount))values.add(amount);
        }
        if(values.isEmpty())return null;
        String type=direction(text,firstAmountAt,amountAts);
        Matcher ref=REFERENCE.matcher(text);
        return new Result(values.get(0),type,ref.find()?ref.group(1):"",currency,values.size()>1);
    }
    // Blank out balance segments (keeping positions), then find credit/debit cues. One side only:
    // that side. Both: the cue closest to the transaction amount wins; a near tie stays "unknown".
    static String direction(String text, int amountAt) { return direction(text, amountAt, new ArrayList<>()); }

    static String direction(String text, int amountAt, ArrayList<Integer> amounts) {
        StringBuilder t = new StringBuilder(text);
        Matcher b = BAL_SEGMENT.matcher(text);
        while (b.find()) for (int i = b.start(); i < b.end(); i++) t.setCharAt(i, ' ');
        String clean = t.toString();
        int c = nearest(clean, amountAt, CREDIT, CR), d = nearest(clean, amountAt, DEBIT, DR);
        if (c < 0 && d < 0) return "unknown";
        if (c < 0) return "expense";
        if (d < 0) return "income";
        if (Math.abs(c - d) <= 3) return "unknown";
        // "NGN15,000 debited and NGN15,000 credited": the other cue also sits next to an amount of
        // its own, so the message contradicts itself — leave it for the user to decide.
        Pattern loser = c < d ? DEBIT : CREDIT;
        Matcher lm = loser.matcher(clean);
        while (lm.find()) for (int a : amounts) if (a != amountAt && Math.abs(a - lm.start()) <= 16) return "unknown";
        return c < d ? "income" : "expense";
    }

    private static int nearest(String text, int at, Pattern... ps) {
        int best = -1;
        for (Pattern p : ps) {
            Matcher m = p.matcher(text);
            while (m.find()) {
                int dist = at < 0 ? m.start() : Math.min(Math.abs(m.start() - at), Math.abs(m.end() - at));
                if (best < 0 || dist < best) best = dist;
            }
        }
        return best;
    }

    private BankAlertParser() {}
}
