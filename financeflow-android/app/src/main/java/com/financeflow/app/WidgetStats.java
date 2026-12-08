package com.financeflow.app;

import android.content.Context;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class WidgetStats extends WidgetBase {
    @Override
    int layout() { return R.layout.widget_stats; }

    @Override
    void bind(Context ctx, RemoteViews v, JSONObject d, int id) {
        text(v, R.id.w_balance, d.optString("balance", "—"));
        text(v, R.id.w_in, d.optString("inV", "—"));
        text(v, R.id.w_out, d.optString("outV", "—"));
        String p = d.optString("period", "");
        text(v, R.id.w_inl, p.isEmpty() ? "In" : "In · " + p);
        text(v, R.id.w_outl, "Out");
    }
}
