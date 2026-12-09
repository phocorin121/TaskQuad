package jp.phocorin.taskquad;

import java.net.URI;
import java.util.Locale;

final class LocalContentPolicy {
    static final String HOST = "appassets.androidplatform.net";
    static String assetPath(String raw) {
        try {
            URI uri = URI.create(raw);
            String path = uri.getPath();
            if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost()) || uri.getRawUserInfo()!=null || path==null || !path.startsWith("/assets/")) return null;
            path=path.substring(1);
            return path.contains("..") || path.contains("\\") || !path.matches("assets/[A-Za-z0-9_./-]+") ? null : path;
        } catch (IllegalArgumentException error) { return null; }
    }
    static boolean publicUrl(String raw) {
        if(raw==null||raw.length()>512)return false;
        try {
            URI uri=URI.create(raw);
            String host=uri.getHost();
            if(!"https".equals(uri.getScheme())||host==null||uri.getRawUserInfo()!=null||uri.getPort()>65535)return false;
            host=host.toLowerCase(Locale.ROOT);
            return host.contains(".")&&!host.endsWith(".localhost")&&!host.endsWith(".local")&&!host.endsWith(".test")&&!host.endsWith(".invalid")&&!host.endsWith(".example")
                &&!host.matches("^(127\\.|10\\.|0\\.|169\\.254\\.|192\\.168\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.).*")
                &&!host.equals("example.com")&&!host.equals("example.org")&&!host.equals("example.net")&&!host.contains(":");
        } catch(IllegalArgumentException error){return false;}
    }
}
