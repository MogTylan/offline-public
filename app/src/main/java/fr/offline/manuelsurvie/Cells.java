package fr.offline.manuelsurvie;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.telephony.CellIdentity;
import android.telephony.CellInfo;
import android.telephony.CellInfoCdma;
import android.telephony.CellInfoGsm;
import android.telephony.CellInfoLte;
import android.telephony.CellInfoNr;
import android.telephony.CellInfoTdscdma;
import android.telephony.CellInfoWcdma;
import android.telephony.CellSignalStrength;
import android.telephony.TelephonyManager;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;

// Antennes-relais captées par le téléphone : type de réseau, force du signal et, quand le réseau
// la donne, la distance à l'antenne tirée de l'avance temporelle (environ 78 m par pas en 4G,
// 550 m en 2G). Sans réseau internet ni base de données.
final class Cells {
    private final Activity activity;
    private final TelephonyManager tm;
    private boolean asked;

    Cells(Activity activity) {
        this.activity = activity;
        tm = (TelephonyManager) activity.getSystemService(Context.TELEPHONY_SERVICE);
    }

    @JavascriptInterface
    @SuppressLint("MissingPermission")
    public String read() {
        try {
            JSONObject out = new JSONObject();
            boolean perm = activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
            out.put("perm", perm);
            out.put("op", tm == null ? "" : tm.getNetworkOperatorName());
            JSONArray list = new JSONArray();
            out.put("cells", list);
            if (tm == null) return out.toString();
            if (!perm) {
                if (!asked) {
                    asked = true;
                    activity.requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION }, Sensors.PERMISSION_REQUEST);
                }
                return out.toString();
            }
            // Demande des mesures fraîches : elles seront lues au prochain appel.
            if (Build.VERSION.SDK_INT >= 29) {
                tm.requestCellInfoUpdate(activity.getMainExecutor(), new TelephonyManager.CellInfoCallback() {
                    @Override public void onCellInfo(List<CellInfo> cells) { }
                });
            }
            List<CellInfo> cells = tm.getAllCellInfo();
            if (cells == null) return out.toString();
            for (CellInfo c : cells) {
                JSONObject o = new JSONObject();
                CellSignalStrength s;
                int ta = Integer.MAX_VALUE;
                double step = 0;
                if (c instanceof CellInfoLte) {
                    o.put("type", "4G");
                    s = ((CellInfoLte) c).getCellSignalStrength();
                    ta = ((CellInfoLte) c).getCellSignalStrength().getTimingAdvance();
                    step = 78;
                } else if (c instanceof CellInfoGsm) {
                    o.put("type", "2G");
                    s = ((CellInfoGsm) c).getCellSignalStrength();
                    ta = ((CellInfoGsm) c).getCellSignalStrength().getTimingAdvance();
                    step = 550;
                } else if (c instanceof CellInfoWcdma) {
                    o.put("type", "3G");
                    s = ((CellInfoWcdma) c).getCellSignalStrength();
                } else if (Build.VERSION.SDK_INT >= 29 && c instanceof CellInfoTdscdma) {
                    o.put("type", "3G");
                    s = ((CellInfoTdscdma) c).getCellSignalStrength();
                } else if (Build.VERSION.SDK_INT >= 29 && c instanceof CellInfoNr) {
                    o.put("type", "5G");
                    s = ((CellInfoNr) c).getCellSignalStrength();
                } else if (c instanceof CellInfoCdma) {
                    o.put("type", "CDMA");
                    s = ((CellInfoCdma) c).getCellSignalStrength();
                } else continue;
                o.put("reg", c.isRegistered());
                o.put("level", s.getLevel());
                int dbm = s.getDbm();
                if (dbm != Integer.MAX_VALUE && dbm != Integer.MIN_VALUE) o.put("dbm", dbm);
                if (ta != Integer.MAX_VALUE && ta >= 0 && step > 0) {
                    o.put("min", ta * step);
                    o.put("max", (ta + 1) * step);
                }
                if (Build.VERSION.SDK_INT >= 30) {
                    CellIdentity id = c.getCellIdentity();
                    CharSequence name = id.getOperatorAlphaShort();
                    if (name != null) o.put("op", name.toString());
                }
                list.put(o);
            }
            return out.toString();
        } catch (Exception e) {
            return "{\"perm\":true,\"cells\":[]}";
        }
    }
}
