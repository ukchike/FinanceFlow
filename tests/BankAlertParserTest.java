package com.financeflow.app;
public final class BankAlertParserTest {
    private static void check(boolean condition,String message){if(!condition)throw new AssertionError(message);}
    public static void main(String[] args){
        BankAlertParser.Result r=BankAlertParser.parse("NGN15000.00 debited from account. Balance: NGN200000.00");
        check(r!=null&&r.amount==15000&&r.type.equals("expense"),"uncommaed amount and balance exclusion");
        r=BankAlertParser.parse("Balance: NGN200000.00. Amount: NGN15,000.00 credited. Ref: ABCD1234");
        check(r!=null&&r.amount==15000&&r.type.equals("income")&&r.reference.equals("ABCD1234"),"balance-first alert/reference");
        r=BankAlertParser.parse("Transfer of ₦1,500.50 on account");
        check(r!=null&&r.type.equals("unknown"),"ambiguous direction never defaults to expense");
        r=BankAlertParser.parse("NGN15,000 debited and NGN15,000 credited");
        check(r!=null&&r.type.equals("unknown"),"conflicting direction");
        r=BankAlertParser.parse("NGN15000 debited; fee NGN50 paid to bank");
        check(r!=null&&r.amountUncertain,"multiple amounts flagged");
        check(BankAlertParser.parse("Your balance: NGN20,000 account")==null,"balance-only notification ignored");
        check(BankAlertParser.parse("New device costs NGN15000")==null,"nonbank wording ignored");
        check(BankAlertParser.parse("NGN15,00 debited from account")==null,"malformed grouping rejected");
        check(BankAlertParser.parse("NGN15000.001 debited from account")==null,"excess decimal precision rejected");
        check(BankAlertParser.parse("N5G network on account")==null,"bare N not treated as currency");
        r=BankAlertParser.parse("USD100.50 credited to account. Balance: USD500");check(r!=null&&r.currency.equals("USD")&&r.amount==100.50,"USD alert");
        r=BankAlertParser.parse("€50 debited for purchase");check(r!=null&&r.currency.equals("EUR"),"EUR alert");
        r=BankAlertParser.parse("GBP25 debited from account");check(r!=null&&r.currency.equals("GBP"),"GBP alert");
        check(BankAlertParser.parse("USD100 credited and NGN150000 debited") == null,"mixed-currency notification needs manual review");
        // Nigerian formats seen in the audit
        r=BankAlertParser.parse("Your account has been debited with NGN5,000.00.");check(r!=null&&r.amount==5000&&r.type.equals("expense"),"amount before a full stop");
        r=BankAlertParser.parse("Acct: 012****345, Amt: NGN5,000.00, Cr, Desc: TRF FROM ADA, Bal: NGN20,000.00");check(r!=null&&r.amount==5000&&r.type.equals("income"),"comma-separated fields with Cr");
        r=BankAlertParser.parse("Debit Alert Acct:0123 Amt:N5,000.00 Bal:N10,000.00");check(r!=null&&r.amount==5000&&r.currency.equals("NGN")&&r.type.equals("expense"),"bare N currency");
        r=BankAlertParser.parse("5,000.00 NGN was debited from your account");check(r!=null&&r.amount==5000&&r.type.equals("expense"),"currency after amount");
        r=BankAlertParser.parse("Dr NGN5,000.00 Acct 0123 Bal NGN1,000.00");check(r!=null&&r.type.equals("expense"),"Dr marker");
        r=BankAlertParser.parse("You received NGN 2,500.00 from JOHN DOE into account 0123");check(r!=null&&r.amount==2500&&r.type.equals("income"),"you received");
        check(BankAlertParser.parse("Get a loan of up to NGN500,000 credited to your account in minutes")==null,"loan advert ignored");
        check(BankAlertParser.parse("Transfer NGN1,000 and win NGN100,000 this week")==null,"promo ignored");
        r=BankAlertParser.parse("Your loan of NGN50,000 has been credited to your account. Bal: NGN60,000");check(r!=null&&r.amount==50000&&r.type.equals("income"),"real loan disbursement kept");
        // Direction: balance CR/DR is ignored; nearest cue to the amount wins
        r=BankAlertParser.parse("Acct:**123 Amt:NGN5,000.00 DR Desc:TRF TO ADA Avail Bal:NGN20,000.00 CR");check(r!=null&&r.type.equals("expense"),"GTB debit with balance CR");
        r=BankAlertParser.parse("Debit Amt:NGN5,000.00 Acc:012**345 Desc:POS PURCHASE Avail Bal:NGN25,000.00CR");check(r!=null&&r.type.equals("expense"),"Access debit with balance CR");
        r=BankAlertParser.parse("Credit Amt:NGN10,000.00 Acc:012**345 Desc:SALARY Avail Bal:NGN35,000.00CR");check(r!=null&&r.type.equals("income"),"Access credit");
        r=BankAlertParser.parse("You just sent ₦5,000 to John Doe. Ref: KD123456");check(r!=null&&r.type.equals("expense"),"Kuda sent");
        r=BankAlertParser.parse("John Doe sent you ₦5,000 into your account");check(r!=null&&r.type.equals("income"),"sent you");
        r=BankAlertParser.parse("₦2,000.00 has been successfully transferred to Ada Obi from your account");check(r!=null&&r.type.equals("expense"),"Opay transferred to");
        r=BankAlertParser.parse("Airtime purchase of ₦100.00 on your account was successful");check(r!=null&&r.type.equals("expense"),"airtime purchase");
        r=BankAlertParser.parse("Payment of NGN 3,500.00 to DSTV from account 0123 successful");check(r!=null&&r.type.equals("expense"),"bill payment");
        r=BankAlertParser.parse("Refund of NGN1,000.00 has been credited to your account");check(r!=null&&r.type.equals("income"),"refund");
        r=BankAlertParser.parse("Transaction Alert: NGN4,500.00 paid at SHOPRITE with card ****1234. Bal: NGN50,000.00 CR");check(r!=null&&r.type.equals("expense"),"card payment with balance CR");
        System.out.println("Bank-alert parser: 33 checks passed.");
    }
}
