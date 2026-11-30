package com.financeflow.app;

import android.content.Context;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class WidgetLeft extends WidgetBase {
    @Override
    int layout() { return R.layout.widget_left; }

    @Override
    void bind(Context ctx, RemoteViews v, JSONObject d, int id) {
        if (locked(d) || !d.has("left")) {
            text(v, R.id.w_left, locked(d) ? "Locked" : "—");
            text(v, R.id.w_line, locked(d) ? "Open FinanceFlow to view" : "Set a monthly budget to see this");
            text(v, R.id.w_foot, "");
            bar(ctx, v, "w", 0);
            return;
        }
        boolean over = d.optBoolean("leftOver");
        text(v, R.id.w_label, d.optString("leftLabel", "Left to spend"));
        text(v, R.id.w_left, d.optString("left", "—"));
        v.setTextColor(R.id.w_left, over ? RED : d.optBoolean("ahead") ? AMBER : GREEN);
        text(v, R.id.w_line, d.optString("leftLine", ""));
        bar(ctx, v, "w", d.optInt("leftPct", 0));
        text(v, R.id.w_foot, d.optString("runway", d.optString("budgetLine", "")));
    }
}
