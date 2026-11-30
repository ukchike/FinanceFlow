package com.financeflow.app;

import android.content.Context;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class WidgetRecent extends WidgetBase {
    @Override
    int layout() { return R.layout.widget_recent; }

    @Override
    void bind(Context ctx, RemoteViews v, JSONObject d, int id) {
        text(v, R.id.w_period, locked(d) ? "Locked" : d.optString("period", ""));
        JSONArray a = arr(d, "recent");
        for (int i = 1; i <= 6; i++) {
            JSONObject t = locked(d) ? null : a.optJSONObject(i - 1);
            int n = idOf(ctx, "r" + i + "_n"), s = idOf(ctx, "r" + i + "_s"), m = idOf(ctx, "r" + i + "_a");
            if (t == null) {
                text(v, n, i == 1 ? (locked(d) ? "Open FinanceFlow to view" : "No entries yet") : "");
                text(v, s, "");
                text(v, m, "");
                continue;
            }
            text(v, n, t.optString("n"));
            text(v, s, t.optString("d") + " · " + t.optString("c"));
            text(v, m, t.optString("a"));
            v.setTextColor(m, t.optBoolean("i") ? GREEN : TEXT);
        }
        open(ctx, v, R.id.w_title, id, "history");
    }
}
