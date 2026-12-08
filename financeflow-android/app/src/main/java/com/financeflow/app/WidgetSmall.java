package com.financeflow.app;

import android.content.Context;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class WidgetSmall extends WidgetBase {
    @Override
    int layout() { return R.layout.widget_small; }

    @Override
    void bind(Context ctx, RemoteViews v, JSONObject d, int id) {
        text(v, R.id.w_balance, d.optString("balance", "—"));
        text(v, R.id.w_sub, locked(d) ? "Open the app to unlock" : d.optString("period", ""));
    }
}
