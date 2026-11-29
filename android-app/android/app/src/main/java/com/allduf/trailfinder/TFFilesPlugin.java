package com.allduf.trailfinder;

import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

// Files the page saves (a GPX, a CSV, a calendar file, a picture) do nothing in the web view: native.js sends them here
// instead, as { name, mime, data (base64) }. The file is written to the app's cache and Android's share sheet opens with
// it (Drive, Files, Gmail, another app), like the iPhone app (ios-app SceneDelegate.swift TFFilesPlugin).
@CapacitorPlugin(name = "TFFiles")
public class TFFilesPlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        String data = call.getString("data");
        if (data == null) { call.reject("No file"); return; }
        String mime = call.getString("mime", "application/octet-stream");
        String name = call.getString("name", "").replaceAll("[/\\\\:]+", "-").trim();
        if (name.isEmpty() || name.startsWith(".")) name = "trail-finder" + name;
        try {
            File dir = new File(getContext().getCacheDir(), "files");
            dir.mkdirs();
            File f = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(data, Base64.DEFAULT)); }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent send = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, name).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().runOnUiThread(() -> getActivity().startActivity(chooser));
            call.resolve();
        } catch (Exception e) {
            call.reject("Couldn't save the file");
        }
    }
}
