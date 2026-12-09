package jp.phocorin.taskquad;

import org.junit.Test;
import static org.junit.Assert.*;

public class LocalContentPolicyTest {
    @Test public void publishedHttpsIsShareable(){assertTrue(LocalContentPolicy.publicUrl("https://taskquad.app/start?from=qr"));}
    @Test public void httpIsNotShareable(){assertFalse(LocalContentPolicy.publicUrl("http://taskquad.app"));}
    @Test public void credentialsAreNotShareable(){assertFalse(LocalContentPolicy.publicUrl("https://user:secret@taskquad.app"));}
    @Test public void localAddressesAreNotShareable(){for(String host:new String[]{"localhost","device.local","192.168.0.1","127.0.0.1","10.0.0.1","172.16.1.2"})assertFalse(host,LocalContentPolicy.publicUrl("https://"+host));}
    @Test public void placeholdersAreNotShareable(){for(String host:new String[]{"example.com","example.org","taskquad.test","taskquad.invalid","taskquad.example"})assertFalse(host,LocalContentPolicy.publicUrl("https://"+host));}
    @Test public void unsafeSchemesAreNotShareable(){for(String value:new String[]{"javascript:alert(1)","file:///data/private","intent://taskquad.app","not a url"})assertFalse(value,LocalContentPolicy.publicUrl(value));}
    @Test public void fontsAreLocalAssets(){assertEquals("assets/fonts/ui.woff2",LocalContentPolicy.assetPath("https://appassets.androidplatform.net/assets/fonts/ui.woff2"));}
    @Test public void qrScriptIsALocalAsset(){assertEquals("assets/vendor/qrcode.js",LocalContentPolicy.assetPath("https://appassets.androidplatform.net/assets/vendor/qrcode.js"));}
    @Test public void wrongAssetOriginIsDenied(){assertNull(LocalContentPolicy.assetPath("https://attacker.app/assets/fonts/ui.woff2"));assertNull(LocalContentPolicy.assetPath("http://appassets.androidplatform.net/assets/a.css"));}
    @Test public void traversalIsDenied(){for(String value:new String[]{"https://appassets.androidplatform.net/assets/../secret","https://appassets.androidplatform.net/assets/%2e%2e/secret","https://appassets.androidplatform.net/assets/%252e%252e/secret"})assertNull(value,LocalContentPolicy.assetPath(value));}
    @Test public void privateAssetPathsAreDenied(){assertNull(LocalContentPolicy.assetPath("https://appassets.androidplatform.net/data/user.db"));assertNull(LocalContentPolicy.assetPath("https://user:secret@appassets.androidplatform.net/assets/a.js"));}
    @Test public void nullAndOversizeAreDenied(){assertFalse(LocalContentPolicy.publicUrl(null));assertFalse(LocalContentPolicy.publicUrl("https://taskquad.app/"+new String(new char[520]).replace('\0','a')));}
}
