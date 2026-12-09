package jp.phocorin.taskquad;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final int SAVE_PNG=410;
    private WebView webView;
    private byte[] pendingPng;
    private String pendingLanguage="en";

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView=new WebView(this);
        webView.setBackgroundColor(0xfffbf7f4);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(false);
        webView.getSettings().setBlockNetworkLoads(true);
        webView.addJavascriptInterface(new NativeActions(),"TaskQuadNative");
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request) {
                Uri uri=request.getUrl();
                return !"https".equals(uri.getScheme())||!LocalContentPolicy.HOST.equals(uri.getHost());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request) {
                String asset=LocalContentPolicy.assetPath(request.getUrl().toString());
                if(asset==null)return unavailable();
                try {
                    String mime=asset.endsWith(".woff2")?"font/woff2":asset.endsWith(".css")?"text/css":asset.endsWith(".js")?"application/javascript":"text/plain";
                    return new WebResourceResponse(mime,asset.endsWith(".woff2")?null:"UTF-8",getAssets().open(asset));
                } catch(java.io.IOException error){return unavailable();}
            }
        });
        setContentView(webView);
        webView.setOnApplyWindowInsetsListener((view,insets)->{
            if(android.os.Build.VERSION.SDK_INT>=30){
                android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
            }else view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        webView.requestApplyInsets();
        try(InputStream input=getAssets().open("index.html")){
            java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
            byte[] buffer=new byte[8192];int count;
            while((count=input.read(buffer))!=-1)bytes.write(buffer,0,count);
            // Keep the existing origin so installed users retain their localStorage.
            webView.loadDataWithBaseURL("https://"+LocalContentPolicy.HOST+"/",bytes.toString(StandardCharsets.UTF_8.name()),"text/html","UTF-8",null);
        }catch(java.io.IOException error){throw new IllegalStateException("Could not load TaskQuad",error);}
    }
    private static WebResourceResponse unavailable(){return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));}
    private void message(String lang,String ja,String en){runOnUiThread(()->Toast.makeText(this,"ja".equals(lang)?ja:en,Toast.LENGTH_LONG).show());}

    private final class NativeActions {
        @JavascriptInterface public void shareAppUrl(String url,String lang){
            if(!LocalContentPolicy.publicUrl(url))return;
            runOnUiThread(()->{
                Intent share=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT,"TaskQuad").putExtra(Intent.EXTRA_TEXT,url);
                try{startActivity(Intent.createChooser(share,"ja".equals(lang)?"TaskQuadを共有":"Share TaskQuad"));}
                catch(android.content.ActivityNotFoundException|SecurityException error){message(lang,"共有できるアプリがありません","No sharing app is available");}
            });
        }
        @JavascriptInterface public void copyUrl(String url,String lang){
            if(LocalContentPolicy.publicUrl(url))runOnUiThread(()->((ClipboardManager)getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("TaskQuad",url)));
        }
        @JavascriptInterface public void savePng(String data,String name,String lang){
            if(data==null||!data.startsWith("data:image/png;base64,")||data.length()>16000000)return;
            if(!"TaskQuad-QR.png".equals(name)&&!"TaskQuad-Lock-Screen.png".equals(name))return;
            try{
                byte[] bytes=Base64.decode(data.substring(22),Base64.DEFAULT);
                byte[] signature=new byte[]{(byte)137,80,78,71,13,10,26,10};
                if(bytes.length<8)return;
                for(int i=0;i<8;i++)if(bytes[i]!=signature[i])return;
                runOnUiThread(()->{
                    pendingPng=bytes;pendingLanguage=lang;
                    Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("image/png").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,name);
                    try{startActivityForResult(save,SAVE_PNG);}
                    catch(android.content.ActivityNotFoundException error){pendingPng=null;message(lang,"画像の保存先を開けませんでした","Could not open the file picker");}
                });
            }catch(IllegalArgumentException error){message(lang,"画像を作成できませんでした","Could not create the image");}
        }
    }
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
        super.onActivityResult(requestCode,resultCode,data);
        if(requestCode!=SAVE_PNG)return;
        byte[] bytes=pendingPng;pendingPng=null;
        if(resultCode!=RESULT_OK||data==null||data.getData()==null||bytes==null)return;
        try(OutputStream output=getContentResolver().openOutputStream(data.getData())){
            if(output==null)throw new java.io.IOException("No output stream");
            output.write(bytes);message(pendingLanguage,"画像を保存しました","Image saved");
        }catch(java.io.IOException|SecurityException error){message(pendingLanguage,"画像を保存できませんでした","Could not save the image");}
    }
    @Override public void onBackPressed(){
        webView.evaluateJavascript("(function(){var c=document.querySelector('.overlay:not(.hidden) .close');if(c){c.click();return true;}return false;})()",result->{if(!"true".equals(result))super.onBackPressed();});
    }
    @Override protected void onDestroy(){webView.removeJavascriptInterface("TaskQuadNative");webView.destroy();super.onDestroy();}
}
