package app.offscript

import android.content.*
import android.content.pm.PackageManager
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import java.io.*
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

private const val repository = "asterxsk/off-script"
private const val apkMime = "application/vnd.android.package-archive"
private val updateUri get() = Uri.parse("content://app.offscript.updates/update.apk")
private val Context.apk get() = File(cacheDir,"update.apk")

fun readLimited(src:InputStream, limit:Int):ByteArray {
    val out = ByteArrayOutputStream()
    val buffer = ByteArray(16384)
    while (true) {
        val count = src.read(buffer)
        if (count < 0) return out.toByteArray()
        require(out.size() + count <= limit) { "File exceeds the ${limit / 1048576} MB limit." }
        out.write(buffer,0,count)
    }
}

// Only the system installer gets a temporary grant for this one private file.
class UpdateProvider: ContentProvider() {
    override fun onCreate() = true
    override fun getType(uri:Uri) = if(uri == updateUri) apkMime else null
    override fun openFile(uri:Uri, mode:String):ParcelFileDescriptor {
        if(uri != updateUri || mode != "r") throw FileNotFoundException()
        return ParcelFileDescriptor.open(context!!.apk,ParcelFileDescriptor.MODE_READ_ONLY)
    }
    override fun query(uri:Uri, projection:Array<out String>?, selection:String?,
                       args:Array<out String>?, order:String?):MatrixCursor {
        require(uri == updateUri)
        val values = mapOf(OpenableColumns.DISPLAY_NAME to "OffScript.apk", OpenableColumns.SIZE to context!!.apk.length())
        val columns = projection?.filter { it in values } ?: values.keys.toList()
        return MatrixCursor(columns.toTypedArray()).apply { addRow(columns.map { values[it] }) }
    }
    override fun insert(uri:Uri, values:ContentValues?) = throw UnsupportedOperationException()
    override fun update(uri:Uri, values:ContentValues?, selection:String?, args:Array<out String>?) = throw UnsupportedOperationException()
    override fun delete(uri:Uri, selection:String?, args:Array<out String>?) = throw UnsupportedOperationException()
}

private fun <T> fetch(address:String, read:(InputStream)->T):T {
    var url = URL(address)
    repeat(6) {
        require(url.protocol == "https" && (url.host in setOf("api.github.com","github.com") ||
            url.host.endsWith(".githubusercontent.com"))) { "Unexpected update location." }
        val conn = url.openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 15000
            conn.readTimeout = 30000
            conn.instanceFollowRedirects = false
            conn.setRequestProperty("User-Agent","OffScript-Android")
            when(val status = conn.responseCode) {
                200 -> return conn.inputStream.use(read)
                301,302,303,307,308 -> url = URL(url,conn.getHeaderField("Location"))
                403,429 -> error("GitHub is busy. Try again later.")
                else -> error("Could not reach the GitHub release (HTTP $status).")
            }
        } finally { conn.disconnect() }
    }
    error("Too many redirects from GitHub.")
}

internal data class Release(val version:String, val url:String, val size:Long, val digest:String)
private fun number(s:String):Long {
    if (!s.matches(Regex("""[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}"""))) return -1
    return s.split('.').fold(0L) { n, part -> n*100000 + part.toLong() }
}

internal fun selectRelease(releases:JSONArray, version:String):Release? {
    var best:Release? = null
    for (i in 0 until releases.length()) {
        val entry = releases.getJSONObject(i)
        val tag = entry.optString("tag_name")
        val v = tag.removePrefix("v")
        if(entry.optBoolean("draft") || tag != "v$v" || number(v) <= number(best?.version ?: version)) continue
        val assets = entry.getJSONArray("assets")
        val name = "OffScript-$tag-Android-arm64.apk"
        val url = "https://github.com/$repository/releases/download/$tag/$name"
        for(j in 0 until assets.length()) {
            val a = assets.getJSONObject(j)
            val size = a.optLong("size")
            if(a.optString("browser_download_url") == url && a.optString("state") == "uploaded" &&
                size in 1..268435456L) {
                best = Release(v,url,size,a.optString("digest").takeIf { it.startsWith("sha256:") } ?: "")
            }
        }
    }
    return best
}

class Updates(private val app:Main) {
    companion object { const val PERMISSION = 7 }
    private val pm = app.packageManager
    private val installed = pm.getPackageInfo(app.packageName,PackageManager.GET_SIGNING_CERTIFICATES)
    val version = installed.versionName!!
    @Volatile private var offered:Release? = null
    private var waiting:Int? = null
    fun check():JSONObject {
        // The project publishes preview builds, which /releases/latest excludes.
        val releases = fetch("https://api.github.com/repos/$repository/releases?per_page=30") {
            JSONArray(readLimited(it,2097152).decodeToString())
        }
        val best=selectRelease(releases,version)
        offered = best
        return JSONObject().put("version",best?.version ?: "").put("size",best?.size ?: 0)
    }

    @Synchronized fun download(requested:String) {
        val release = offered?.takeIf { it.version == requested } ?: error("Check for updates again.")
        val part = File.createTempFile("update-",".apk",app.cacheDir)
        try {
            val hash = MessageDigest.getInstance("SHA-256")
            fetch(release.url) { src ->
                part.outputStream().use { out ->
                    val buffer = ByteArray(65536)
                    var total = 0L
                    while(true) {
                        val count = src.read(buffer)
                        if(count < 0) break
                        total += count
                        require(total <= release.size) { "Unexpected update size." }
                        hash.update(buffer,0,count)
                        out.write(buffer,0,count)
                    }
                    require(total == release.size) { "Incomplete download. Try again." }
                }
            }
            val digest = "sha256:" + hash.digest().joinToString("") { "%02x".format(it) }
            require(release.digest.isEmpty() || digest == release.digest) { "Update checksum failed." }
            val next = pm.getPackageArchiveInfo(part.path,PackageManager.GET_SIGNING_CERTIFICATES)
            val signers = installed.signingInfo!!.apkContentsSigners.toSet()
            require(next != null && next.packageName == app.packageName && next.versionName == requested &&
                next.longVersionCode > installed.longVersionCode && signers.isNotEmpty() &&
                next.signingInfo?.apkContentsSigners?.toSet() == signers) { "Update identity or version check failed." }
            check(part.renameTo(app.apk)) { "Unable to save update." }
        } finally { part.delete() }
    }

    fun install(n:Int) {
        if (app.isDestroyed) return
        try {
            require(!Recorder.active) { "Stop recording before installing an update." }
            if (!pm.canRequestPackageInstalls()) {
                waiting = n
                app.startActivityForResult(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${app.packageName}")),PERMISSION)
                return
            }
            require(app.apk.isFile) { "Download the update again." }
            app.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(updateUri,apkMime)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
            app.ok(n,true)
        } catch(e:Exception) {
            waiting = null
            app.fail(n,e.message ?: "Could not open Android installer.")
        }
    }
    fun resumeInstall() {
        val n = waiting ?: return
        waiting = null
        if (pm.canRequestPackageInstalls()) install(n)
        else app.fail(n,"Installation permission was not granted.")
    }
}
