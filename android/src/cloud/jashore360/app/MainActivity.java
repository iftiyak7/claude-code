package cloud.jashore360.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkInfo;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.GeolocationPermissions;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.net.URL;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HashSet;
import java.util.Set;

/**
 * Jashore360 is a web app; this activity is a thin, fast WebView shell around it.
 * The site URL comes from assets/config.json (written by the server installer),
 * falling back to R.string.app_url.
 */
public class MainActivity extends Activity {
    private static final int REQ_FILE = 1;
    private static final int REQ_LOCATION = 2;
    private static final String PREFS = "jashore360";

    private WebView web;
    private ProgressBar bar;
    private View offline;
    private String home;
    private String host;
    private final Set<String> hosts = new HashSet<String>();   // the site's own domains (current one plus older ones)
    private ValueCallback<Uri[]> fileCallback;
    private GeolocationPermissions.Callback geoCallback;
    private String geoOrigin;
    private boolean shown;
    private View skeleton;             // the home page's shape, drawn by the app itself until the page has painted
    private ObjectAnimator pulse;
    private boolean failed;
    private volatile boolean forceOffline;   // the server could not be reached although the phone has a network
    private volatile boolean syncing;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        home = readUrl();
        host = Uri.parse(home).getHost();
        if (host != null) addHost(host);

        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        web.setVisibility(View.INVISIBLE);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));

        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        bar.setIndeterminate(false);
        bar.setVisibility(View.GONE);
        bar.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#0e9f6e")));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(-1, dp(3));
        lp.gravity = Gravity.TOP;
        root.addView(bar, lp);

        skeleton = buildSkeleton();
        root.addView(skeleton, new FrameLayout.LayoutParams(-1, -1));

        offline = buildOffline();
        offline.setVisibility(View.GONE);
        root.addView(offline, new FrameLayout.LayoutParams(-1, -1));
        root.setBackgroundColor(Color.parseColor("#0f1b2d"));
        setContentView(root);
        fitSystemBars(root);
        setupBack();

        setupWeb();
        if (offline()) web.getSettings().setCacheMode(WebSettings.LOAD_CACHE_ELSE_NETWORK);   // photos seen before still show
        watchNetwork();
        if (state != null) web.restoreState(state);
        Uri link = getIntent().getData();
        if (finishGoogleSignIn(link)) return;
        if (state == null || web.getUrl() == null) web.loadUrl(link != null && isOwn(link) ? link.toString() : home);
    }

    private void setupWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setGeolocationEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setAllowFileAccess(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " Jashore360App/" + versionCode());
        CookieManager.getInstance().setAcceptCookie(true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri u = Uri.parse(url);
                if (isOwn(u) && u.getPath() != null && u.getPath().startsWith("/api/auth/google/start")) {
                    startGoogleSignIn(u);
                    return true;
                }
                if (isOwn(u) && !u.getPath().startsWith("/download/")) return false;
                openExternal(u);
                return true;
            }

            // The app's own files (page, styles, scripts) always come from the copy on the phone, so the app opens at once;
            // that copy is refreshed in the background (see "offline copy" below). Without internet the data comes from it too.
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!"GET".equals(req.getMethod()) || !isOwn(u)) return null;
                String p = localPath(u.getPath());
                if (p == null || (p.startsWith("api/") && !offline())) return null;
                return localResponse(p);
            }

            // Show the page as soon as its first frame is drawn, not after every image and font has loaded.
            @Override
            public void onPageCommitVisible(WebView view, String url) {
                if (!failed && !shown) showPage();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (failed) return;
                if (!offline()) syncCopy();
                if (!shown) showPage();
                CookieManager.getInstance().flush();
            }

            // Only called for main-frame failures.
            @Override
            public void onReceivedError(WebView view, int code, String description, String failingUrl) {
                if (!forceOffline && hasLocal("app.html")) {          // the site is unreachable: open the copy on the phone instead
                    forceOffline = true;
                    web.getSettings().setCacheMode(WebSettings.LOAD_CACHE_ELSE_NETWORK);
                    view.loadUrl(home);
                    return;
                }
                failed = true;
                hideSkeleton();
                offline.setVisibility(View.VISIBLE);
                web.setVisibility(View.INVISIBLE);
                shown = false;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int p) {
                // While the app opens, the page's own skeleton shows the wait; a web-style loading line would only add to it.
                bar.setProgress(p);
                bar.setVisibility(p >= 100 || !shown ? View.GONE : View.VISIBLE);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    startActivityForResult(pickerIntent(params), REQ_FILE);
                } catch (ActivityNotFoundException e) {
                    try {                                    // no photo picker on this phone: the usual file screen
                        Intent i = params.createIntent();
                        if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                        startActivityForResult(i, REQ_FILE);
                    } catch (ActivityNotFoundException e2) {
                        fileCallback = null;
                        return false;
                    }
                }
                return true;
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (Build.VERSION.SDK_INT < 23 || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                        || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                    cb.invoke(origin, true, false);
                    return;
                }
                geoOrigin = origin;
                geoCallback = cb;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOCATION);
            }
        });

        web.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String ua, String disposition, String mime, long length) {
                openExternal(Uri.parse(url));
            }
        });
    }

    private View buildOffline() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(32), dp(32), dp(32), dp(32));
        box.setBackgroundColor(Color.parseColor("#0f1b2d"));
        box.setClickable(true);

        TextView title = new TextView(this);
        title.setText(R.string.offline_title);
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView body = new TextView(this);
        body.setText(R.string.offline_body);
        body.setTextColor(Color.parseColor("#b5bfd0"));
        body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        body.setGravity(Gravity.CENTER);
        body.setPadding(0, dp(10), 0, dp(24));
        box.addView(body);

        Button retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                failed = false;
                forceOffline = false;
                offline.setVisibility(View.GONE);
                String url = web.getUrl();
                web.loadUrl(url == null || url.startsWith("data:") ? home : url);
            }
        });
        box.addView(retry, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        Button call = new Button(this);
        call.setText(R.string.call_999);
        call.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openExternal(Uri.parse("tel:999"));
            }
        });
        box.addView(call, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return box;
    }

    /*
     * Google does not allow signing in inside a WebView, so sign-in runs in the phone's browser. A random secret is kept here;
     * the server only learns its SHA-256, and when the browser sends us back a one-time code we redeem it together with the
     * secret. Another app that catches the jashore360:// link cannot use the code without the secret.
     */
    private void startGoogleSignIn(Uri start) {
        byte[] raw = new byte[32];
        new SecureRandom().nextBytes(raw);
        String secret = hex(raw);
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("gsecret", secret).apply();
        openExternal(start.buildUpon().appendQueryParameter("app", sha256(secret)).build());
    }

    private boolean finishGoogleSignIn(Uri link) {
        if (link == null || !"jashore360".equals(link.getScheme()) || !"auth".equals(link.getHost())) return false;
        String code = link.getQueryParameter("code");
        String secret = getSharedPreferences(PREFS, MODE_PRIVATE).getString("gsecret", null);
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove("gsecret").apply();
        Uri base = Uri.parse(home);
        if (code == null || secret == null) {
            web.loadUrl(home);
            return true;
        }
        web.loadUrl(base.getScheme() + "://" + base.getAuthority() + "/api/auth/google/finish?code=" + Uri.encode(code) + "&s=" + secret);
        return true;
    }

    private static String sha256(String s) {
        try {
            return hex(MessageDigest.getInstance("SHA-256").digest(s.getBytes("UTF-8")));
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format("%02x", x & 0xff));
        return sb.toString();
    }

    /* ---------------- offline copy ----------------
     * The APK carries the app's files and a snapshot of the data (assets/www, added when the server builds the APK).
     * Whenever the app is online it fetches the list of files with their SHA-256 (/api/shell), downloads only the changed
     * ones and the current data into files/www, and checks every download against its fingerprint. The page and its scripts
     * are always answered from files/www (else from the copy in the APK), so the app opens without waiting for the network;
     * a new version of them is used from the next start after it was downloaded. Online, the data comes from the site;
     * without internet, /api/bootstrap is answered from the copy as well.
     */
    private boolean offline() {
        if (forceOffline) return true;
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        NetworkInfo n = cm == null ? null : cm.getActiveNetworkInfo();
        return n == null || !n.isConnected();
    }

    private void watchNetwork() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (cm == null) return;
        try {
            cm.registerNetworkCallback(new NetworkRequest.Builder().build(), new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network network) {
                    forceOffline = false;
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() { web.getSettings().setCacheMode(WebSettings.LOAD_DEFAULT); }
                    });
                }
            });
        } catch (RuntimeException ignored) {
        }
    }

    static String localPath(String path) {
        if (path == null || path.contains("..")) return null;
        if (path.equals("/") || path.equals("/app") || path.startsWith("/app/")) return "app.html";
        if (path.equals("/api/bootstrap")) return "api/bootstrap.json";
        String p = path.substring(1);
        if (p.equals("app.css") || p.equals("i18n.js") || p.equals("icons.js") || p.equals("icon.svg") || p.equals("manifest.webmanifest")) return p;
        if (p.startsWith("js/") && p.endsWith(".js") && p.indexOf('/', 3) < 0) return p;
        return null;
    }

    private File localFile(String p) {
        return new File(new File(getFilesDir(), "www"), p);
    }

    private boolean hasLocal(String p) {
        if (localFile(p).isFile()) return true;
        try {
            getAssets().open("www/" + p).close();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private WebResourceResponse localResponse(String p) {
        if (p == null) return null;
        InputStream in = null;
        try {
            File f = localFile(p);
            in = f.isFile() ? new FileInputStream(f) : getAssets().open("www/" + p);
        } catch (Exception e) {
            return null;
        }
        String type = p.endsWith(".html") ? "text/html" : p.endsWith(".css") ? "text/css" : p.endsWith(".js") ? "application/javascript"
                : p.endsWith(".svg") ? "image/svg+xml" : p.endsWith(".webmanifest") ? "application/manifest+json" : "application/json";
        return new WebResourceResponse(type, "utf-8", in);
    }

    private void syncCopy() {
        final long now = System.currentTimeMillis();
        if (syncing || now - getSharedPreferences(PREFS, MODE_PRIVATE).getLong("synced", 0) < 2 * 60 * 1000) return;
        syncing = true;
        final Uri base = Uri.parse(home);
        final String origin = base.getScheme() + "://" + base.getAuthority();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject known = readJson(localFile(".manifest.json"));
                    JSONObject next = new JSONObject();
                    JSONArray files = new JSONObject(new String(fetch(origin + "/api/shell"), "UTF-8")).getJSONArray("files");
                    for (int i = 0; i < files.length(); i++) {
                        JSONObject f = files.getJSONObject(i);
                        String p = f.getString("path"), sha = f.getString("sha256");
                        if (localPath("/" + p) == null && !p.equals("app.html")) continue;      // only the app's own files
                        if (!sha.equals(known.optString(p)) || !localFile(p).isFile()) {
                            byte[] data = fetch(origin + "/" + p);
                            if (!sha.equals(hex(MessageDigest.getInstance("SHA-256").digest(data)))) continue;   // damaged download
                            write(localFile(p), data);
                        }
                        next.put(p, sha);
                    }
                    byte[] boot = fetch(origin + "/api/bootstrap");
                    new JSONObject(new String(boot, "UTF-8"));                                  // only valid data replaces the old
                    write(localFile("api/bootstrap.json"), boot);
                    write(localFile(".manifest.json"), next.toString().getBytes("UTF-8"));
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit().putLong("synced", now).apply();
                } catch (Exception ignored) {
                } finally {
                    syncing = false;
                }
            }
        }).start();
    }

    private static byte[] fetch(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(20000);
        try {
            if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
            InputStream in = c.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toByteArray();
        } finally {
            c.disconnect();
        }
    }

    private static void write(File f, byte[] data) throws Exception {
        f.getParentFile().mkdirs();
        File tmp = new File(f.getPath() + ".part");
        FileOutputStream out = new FileOutputStream(tmp);
        try {
            out.write(data);
        } finally {
            out.close();
        }
        if (!tmp.renameTo(f)) throw new Exception("rename");
    }

    private static JSONObject readJson(File f) {
        try {
            FileInputStream in = new FileInputStream(f);
            byte[] b = new byte[(int) f.length()];
            int n = in.read(b);
            in.close();
            return new JSONObject(new String(b, 0, Math.max(n, 0), "UTF-8"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private boolean isOwn(Uri u) {
        String scheme = u.getScheme();
        String h = u.getHost();
        return ("https".equals(scheme) || "http".equals(scheme)) && h != null && hosts.contains(h.toLowerCase());
    }

    private void openExternal(Uri u) {
        Intent i;
        String scheme = u.getScheme() == null ? "" : u.getScheme();
        if (scheme.equals("tel")) i = new Intent(Intent.ACTION_DIAL, u);
        else if (scheme.equals("intent")) {
            try {
                i = Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME);
                i.addCategory(Intent.CATEGORY_BROWSABLE);
                i.setComponent(null);
                i.setSelector(null);
            } catch (Exception e) {
                return;
            }
        } else i = new Intent(Intent.ACTION_VIEW, u);
        try {
            startActivity(i);
        } catch (ActivityNotFoundException ignored) {
        }
    }

    private String readUrl() {
        try {
            InputStream in = getAssets().open("config.json");
            byte[] buf = new byte[in.available()];
            int n = in.read(buf);
            in.close();
            JSONObject cfg = new JSONObject(new String(buf, 0, Math.max(n, 0), "UTF-8"));
            org.json.JSONArray extra = cfg.optJSONArray("hosts");
            for (int i = 0; extra != null && i < extra.length(); i++) addHost(extra.optString(i, ""));
            String url = cfg.optString("url", "");
            if (url.startsWith("https://") || url.startsWith("http://")) return url;
        } catch (Exception ignored) {
        }
        return getString(R.string.app_url);
    }

    private void addHost(String h) {
        h = h.trim().toLowerCase();
        if (h.length() == 0) return;
        if (h.startsWith("www.")) h = h.substring(4);
        hosts.add(h);
        hosts.add("www." + h);
    }

    private int versionCode() {
        try {
            PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
            return p.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    // Photos and videos go through Android's own photo picker where there is one (it always hands the files back, unlike
    // some phone galleries); anything else, or an older phone, gets the usual "open a file" screen.
    private Intent pickerIntent(WebChromeClient.FileChooserParams params) {
        boolean multiple = params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE;
        boolean images = false, videos = false, other = false;
        String[] accept = params.getAcceptTypes();
        for (String group : accept == null ? new String[0] : accept) {
            for (String t : group.split(",")) {
                t = t.trim().toLowerCase();
                if (t.isEmpty()) continue;
                if (t.startsWith("image/")) images = true;
                else if (t.startsWith("video/")) videos = true;
                else other = true;
            }
        }
        if (Build.VERSION.SDK_INT >= 33 && (images || videos) && !other) {
            Intent pick = new Intent("android.provider.action.PICK_IMAGES");
            if (images != videos) pick.setType(images ? "image/*" : "video/*");
            if (multiple) pick.putExtra("android.provider.extra.PICK_IMAGES_MAX", 5);
            return pick;
        }
        Intent i = params.createIntent();
        if (multiple) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        return i;
    }

    @Override
    protected void onActivityResult(int req, int result, Intent data) {
        if (req == REQ_FILE) {
            // Several picked files come back as ClipData, which FileChooserParams.parseResult ignores (it reads getData()
            // only), so read both; otherwise the page gets nothing and the photos are silently lost.
            Uri[] uris = null;
            if (result == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    uris = new Uri[clip.getItemCount()];
                    for (int i = 0; i < uris.length; i++) uris[i] = clip.getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    uris = new Uri[]{data.getData()};
                }
            }
            if (fileCallback != null) fileCallback.onReceiveValue(uris);
            fileCallback = null;
            return;
        }
        super.onActivityResult(req, result, data);
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] results) {
        if (req == REQ_LOCATION && geoCallback != null) {
            boolean ok = false;
            for (int r : results) ok |= r == PackageManager.PERMISSION_GRANTED;
            geoCallback.invoke(geoOrigin, ok, false);
            geoCallback = null;
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri link = intent.getData();
        if (finishGoogleSignIn(link)) return;
        if (link != null && isOwn(link)) web.loadUrl(link.toString());
    }

    /*
     * Android 15+ draws every app edge to edge (behind the status and navigation bars). The page is kept clear of the bars,
     * the screen cutout and the keyboard by padding it by their size; the dark background shows in the bar areas, as before.
     */
    private void showPage() {
        shown = true;
        web.setVisibility(View.VISIBLE);
        hideSkeleton();
    }

    private void hideSkeleton() {
        if (skeleton == null) return;
        final View sk = skeleton;
        skeleton = null;
        if (pulse != null) pulse.cancel();
        sk.animate().alpha(0f).setDuration(160).withEndAction(new Runnable() {
            @Override
            public void run() { sk.setVisibility(View.GONE); }
        });
    }

    /*
     * Skeleton: the home page's layout (top bar, headline, search, banner, emergency card, categories) as soft blocks
     * that gently pulse, shown from the very first frame while the page itself is still loading. The page then paints the
     * same shapes (app.html) and its content replaces them, so nothing jumps. Sizes are the page's own, in dp = CSS px.
     */
    private View buildSkeleton() {
        final int bg = Color.parseColor("#0b1220"), blk = Color.parseColor("#1a2538"), card = Color.parseColor("#131c2d");
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(20), dp(16), dp(20), 0);
        col.setBackgroundColor(bg);

        LinearLayout top = hrow();
        top.addView(sk(blk, 14), box(44, 44));
        LinearLayout lines = vcol();
        lines.addView(sk(blk, 8), box(70, 10));
        lines.addView(sk(blk, 8), gapTop(box(110, 15), 7));
        top.addView(lines, gapLeft(new LinearLayout.LayoutParams(-2, -2), 12));
        top.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1f));
        top.addView(sk(blk, 14), box(44, 44));
        top.addView(sk(blk, 14), gapLeft(box(44, 44), 12));
        col.addView(top, new LinearLayout.LayoutParams(-1, -2));

        col.addView(part(blk, 26, .88f, 10), gapTop(new LinearLayout.LayoutParams(-1, dp(26)), 28));
        col.addView(part(blk, 26, .42f, 10), gapTop(new LinearLayout.LayoutParams(-1, dp(26)), 10));

        LinearLayout search = hrow();
        search.addView(sk(blk, 16), new LinearLayout.LayoutParams(0, dp(54), 1f));
        search.addView(sk(blk, 16), gapLeft(box(54, 54), 10));
        col.addView(search, gapTop(new LinearLayout.LayoutParams(-1, -2), 22));

        View banner = new View(this) {                       // 12:5, like the page's banners
            @Override
            protected void onMeasure(int w, int h) {
                int width = MeasureSpec.getSize(w);
                setMeasuredDimension(width, width * 5 / 12);
            }
        };
        banner.setBackground(round(blk, 22, 0));
        col.addView(banner, gapTop(new LinearLayout.LayoutParams(-1, -2), 20));

        LinearLayout em = vcol();
        em.setPadding(dp(16), dp(16), dp(16), dp(16));
        em.setBackground(round(card, 22, Color.parseColor("#233047")));
        LinearLayout r1 = hrow();
        r1.addView(sk(bg, 14), box(44, 44));
        LinearLayout l2 = vcol();
        l2.addView(part(bg, 15, .6f, 8), new LinearLayout.LayoutParams(-1, dp(15)));
        l2.addView(part(bg, 10, .85f, 8), gapTop(new LinearLayout.LayoutParams(-1, dp(10)), 8));
        r1.addView(l2, gapLeft(new LinearLayout.LayoutParams(0, -2, 1f), 12));
        r1.addView(sk(bg, 14), gapLeft(box(86, 44), 12));
        em.addView(r1, new LinearLayout.LayoutParams(-1, -2));
        LinearLayout tiles = hrow();
        for (int i = 0; i < 5; i++) {
            LinearLayout t = vcol();
            t.setGravity(Gravity.CENTER_HORIZONTAL);
            t.addView(sk(bg, 14), new LinearLayout.LayoutParams(-1, dp(56)));
            t.addView(sk(bg, 4), gapTop(new LinearLayout.LayoutParams(dp(40), dp(8)), 8));
            tiles.addView(t, gapLeft(new LinearLayout.LayoutParams(0, -2, 1f), i == 0 ? 0 : 12));
        }
        em.addView(tiles, gapTop(new LinearLayout.LayoutParams(-1, -2), 18));
        col.addView(em, gapTop(new LinearLayout.LayoutParams(-1, -2), 36));

        col.addView(sk(blk, 8), gapTop(box(96, 18), 30));
        LinearLayout cats = hrow();
        for (int i = 0; i < 6; i++) {
            LinearLayout t = vcol();
            t.setGravity(Gravity.CENTER_HORIZONTAL);
            t.addView(sk(blk, 18), box(64, 64));
            t.addView(sk(blk, 4), gapTop(box(44, 8), 8));
            cats.addView(t, gapLeft(new LinearLayout.LayoutParams(-2, -2), i == 0 ? 0 : 14));
        }
        col.addView(cats, gapTop(new LinearLayout.LayoutParams(-1, -2), 16));

        pulse = ObjectAnimator.ofFloat(col, "alpha", 1f, .6f);
        pulse.setDuration(750);
        pulse.setRepeatCount(ValueAnimator.INFINITE);
        pulse.setRepeatMode(ValueAnimator.REVERSE);
        pulse.start();
        return col;
    }

    private GradientDrawable round(int color, int radius, int stroke) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(radius));
        if (stroke != 0) g.setStroke(dp(1), stroke);
        return g;
    }

    private View sk(int color, int radius) {
        View v = new View(this);
        v.setBackground(round(color, radius, 0));
        return v;
    }

    // a bar a given share of the row wide
    private View part(int color, int h, float share, int radius) {
        LinearLayout row = hrow();
        row.addView(sk(color, radius), new LinearLayout.LayoutParams(0, dp(h), share));
        row.addView(new View(this), new LinearLayout.LayoutParams(0, dp(h), 1f - share));
        return row;
    }

    private LinearLayout hrow() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }

    private LinearLayout vcol() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        return l;
    }

    private LinearLayout.LayoutParams box(int w, int h) {
        return new LinearLayout.LayoutParams(dp(w), dp(h));
    }

    private LinearLayout.LayoutParams gapTop(LinearLayout.LayoutParams p, int top) {
        p.topMargin = dp(top);
        return p;
    }

    private LinearLayout.LayoutParams gapLeft(LinearLayout.LayoutParams p, int left) {
        p.leftMargin = dp(left);
        return p;
    }

    private void fitSystemBars(View root) {
        if (Build.VERSION.SDK_INT < 35) return;               // older Android lays the page out below the bars itself
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                int l = in.getSystemWindowInsetLeft(), t = in.getSystemWindowInsetTop(), r = in.getSystemWindowInsetRight(), b = in.getSystemWindowInsetBottom();
                try {      // WindowInsets.Type (Android 11+): bars, keyboard and cutout, read by name so the app builds against an older SDK
                    Class<?> type = Class.forName("android.view.WindowInsets$Type");
                    int mask = (Integer) type.getMethod("systemBars").invoke(null) | (Integer) type.getMethod("ime").invoke(null)
                            | (Integer) type.getMethod("displayCutout").invoke(null);
                    Object ins = WindowInsets.class.getMethod("getInsets", int.class).invoke(in, mask);
                    Class<?> ic = ins.getClass();
                    l = ic.getField("left").getInt(ins);
                    t = ic.getField("top").getInt(ins);
                    r = ic.getField("right").getInt(ins);
                    b = ic.getField("bottom").getInt(ins);
                } catch (Exception ignored) {
                }
                v.setPadding(l, t, r, b);
                return in;
            }
        });
        root.requestApplyInsets();
    }

    /*
     * Back: one step back in the app, or out of it. Android 13+ sends the back gesture through OnBackInvokedCallback (and,
     * for apps made for Android 16, only there); it is registered by name so the app still builds against an older SDK.
     */
    private void setupBack() {
        if (Build.VERSION.SDK_INT < 33) return;
        try {
            Class<?> cb = Class.forName("android.window.OnBackInvokedCallback");
            Class<?> disp = Class.forName("android.window.OnBackInvokedDispatcher");
            Object dispatcher = Activity.class.getMethod("getOnBackInvokedDispatcher").invoke(this);
            Object callback = Proxy.newProxyInstance(cb.getClassLoader(), new Class<?>[]{cb}, new InvocationHandler() {
                @Override
                public Object invoke(Object self, Method m, Object[] args) {
                    String n = m.getName();
                    if (n.equals("onBackInvoked")) { goBack(); return null; }
                    if (n.equals("hashCode")) return System.identityHashCode(self);
                    if (n.equals("equals")) return self == args[0];
                    if (n.equals("toString")) return "Jashore360Back";
                    return null;
                }
            });
            disp.getMethod("registerOnBackInvokedCallback", int.class, cb).invoke(dispatcher, 0, callback);
        } catch (Exception ignored) {
        }
    }

    private void goBack() {
        if (offline.getVisibility() == View.VISIBLE) { finish(); return; }
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    public void onBackPressed() {      // Android 12 and older, and 13–15 when the system still uses this path
        goBack();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onResume() {
        super.onResume();
        forceOffline = false;
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
