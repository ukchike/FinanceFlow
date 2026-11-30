package com.financeflow.app;

import android.content.Context;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class WidgetBudgets extends WidgetBase {
    @Override
    int layout() { return R.layout.widget_budgets; }

    @Override
    void bind(Context ctx, RemoteViews v, JSONObject d, int id) {
        int pct = d.optInt("budgetPct", -1);
        if (locked(d) || pct < 0) {
            text(v, R.id.w_pct, "");
            text(v, R.id.w_foot, locked(d) ? "Open FinanceFlow to view" : "No budgets set yet");
            bar(ctx, v, "w", 0);
        } else {
            text(v, R.id.w_pct, pct + "% used");
            v.setTextColor(R.id.w_pct, pctColor(pct));
            text(v, R.id.w_foot, d.optString("budgetLine", ""));
            bar(ctx, v, "w", pct);
        }
        JSONArray a = arr(d, "budgets");
        for (int i = 1; i <= 4; i++) {
            JSONObject b = a.optJSONObject(i - 1);
            int nameId = idOf(ctx, "b" + i + "_n"), valId = idOf(ctx, "b" + i + "_t");
            if (b == null || locked(d)) {
                text(v, nameId, "");
                text(v, valId, "");
                bar(ctx, v, "b" + i, 0);
                continue;
            }
            int p = b.optInt("pct", 0);
            text(v, nameId, b.optString("n"));
            text(v, valId, b.optString("t") + " · " + p + "%");
            v.setTextColor(valId, pctColor(p));
            bar(ctx, v, "b" + i, p);
        }
        open(ctx, v, R.id.w_title, id, "budgets");
    }
}
