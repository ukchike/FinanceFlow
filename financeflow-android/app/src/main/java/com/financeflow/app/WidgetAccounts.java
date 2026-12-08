package com.financeflow.app;

import android.content.Context;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class WidgetAccounts extends WidgetBase {
    @Override
    int layout() { return R.layout.widget_accounts; }

    @Override
    void bind(Context ctx, RemoteViews v, JSONObject d, int id) {
        text(v, R.id.w_total, locked(d) ? "Locked" : d.optString("balance", ""));
        JSONArray a = arr(d, "accounts");
        for (int i = 1; i <= 4; i++) {
            JSONObject t = locked(d) ? null : a.optJSONObject(i - 1);
            text(v, idOf(ctx, "a" + i + "_n"), t == null ? "" : t.optString("n"));
            text(v, idOf(ctx, "a" + i + "_b"), t == null ? "" : t.optString("b"));
        }
    }
}
