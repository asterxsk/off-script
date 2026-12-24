package app.offscript

import org.json.JSONArray
import org.json.JSONObject

fun main() {
    fun fixture(v:String,owner:String="asterxsk",draft:Boolean=false)=JSONObject()
        .put("tag_name","v$v").put("draft",draft).put("prerelease",true)
        .put("assets", JSONArray().put(JSONObject().put("size",12345).put("state","uploaded")
           .put("browser_download_url","https://github.com/$owner/off-script/releases/download/v$v/OffScript-v$v-Android-arm64.apk")))
    val feed=JSONArray().put(fixture("0.0.1")).put(fixture("1.0.0",draft=true))
        .put(fixture("9.9.9","different")).put(fixture("0.0.10")).put(fixture("0.0.4"))
        .put(fixture("1.0.0-beta")).put(fixture("0.1.0").put("assets",JSONArray()))
    check(selectRelease(feed,"0.0.3")?.version=="0.0.10")
    check(selectRelease(feed,"0.0.10")==null)
    check(selectRelease(feed,"0.1.0")==null)
    println("GitHub release tests passed")
}
