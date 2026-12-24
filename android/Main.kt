package app.offscript
import android.app.*
import android.content.res.Configuration
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.FrameLayout
import android.provider.OpenableColumns
import android.content.*
import android.content.pm.PackageManager
import android.media.*
import android.os.*
import android.provider.CalendarContract
import android.webkit.*
import java.io.*
import java.net.*
import java.util.concurrent.Executors
import org.json.*
import kotlin.concurrent.thread
import kotlin.math.abs

const val flags=PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
fun Context.openNote(id:String)=PendingIntent.getActivity(this,id.hashCode(),Intent(this,Main::class.java).setAction("open").putExtra("id",id),flags)
fun Context.manager()=getSystemService(NotificationManager::class.java)
fun Context.channel(id:String,name:String,priority:Int){manager().createNotificationChannel(NotificationChannel(id,name,priority))}
fun Context.schedule(a:JSONObject):Boolean{
 val key=a.getString("id")
 val p=PendingIntent.getBroadcast(this,key.hashCode(),Intent(this,Reminder::class.java).setAction(key),flags)
 val svc=getSystemService(AlarmManager::class.java)
 svc.cancel(p)
 manager().cancel(key.hashCode())
 if(a.optString("status")!="saved")return false
 val due=a.getLong("due")
 val exact=Build.VERSION.SDK_INT<31||svc.canScheduleExactAlarms()
 if(exact)svc.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,due,p)
 else svc.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,due,p)
 return exact
}
class Reminder:BroadcastReceiver(){
 override fun onReceive(c:Context,i:Intent){
  val file=File(c.filesDir,"notes.json")
  if(!file.exists())return
  val list=JSONObject(file.readText()).optJSONArray("alerts")?:return
  for(j in 0 until list.length()){
   val a=list.getJSONObject(j)
   if(a.optString("status")!="saved")continue
   if(i.action==Intent.ACTION_BOOT_COMPLETED){if(a.getLong("due")>System.currentTimeMillis())c.schedule(a);continue}
   if(a.getString("id")!=i.action)continue
   c.channel("alerts","Reminders",4)
   c.manager().notify(i.action.hashCode(),Notification.Builder(c,"alerts").setContentTitle(a.getString("title")).setContentText("Open note to snooze, edit or mark done").setSmallIcon(R.drawable.small).setAutoCancel(true).setContentIntent(c.openNote(a.optString("note"))).build())
  }
 }
}
class Recorder:Service(){
 companion object{
 @Volatile var active=false
 @Volatile var paused=false
 @Volatile var level=0
 @Volatile var error=""
 @Volatile var key=""
 var worker:Thread?=null
 }
 override fun onBind(i:Intent?)=null
 override fun onStartCommand(i:Intent?,flags:Int,startId:Int):Int{
  if(active||i==null)return START_NOT_STICKY
  key=i.getStringExtra("id")!!
  channel("record","Recording",2)
  startForeground(13,Notification.Builder(this,"record").setContentTitle("Recording in Off Script").setContentText("Tap to pause or stop").setOngoing(true).setContentIntent(openNote("")).setSmallIcon(R.drawable.small).build())
  active=true;paused=false;error=""
  worker=thread{
   var mic:AudioRecord?=null
   try{
    val size=maxOf(8192,AudioRecord.getMinBufferSize(16000,16,2))
    mic=AudioRecord(MediaRecorder.AudioSource.MIC,16000,16,2,size)
    mic.startRecording()
    if(mic.recordingState!=AudioRecord.RECORDSTATE_RECORDING)throw IOException("Microphone unavailable")
    File(filesDir,"$key.pcm").outputStream().use{out->
     val block=ByteArray(3200)
     while(active){
      val n=mic.read(block,0,block.size)
      if(n<0)throw IOException("Microphone interrupted")
      if(paused){level=0;continue}
      var peak=0
      for(k in 1 until n step 2)peak=maxOf(peak,abs(block[k].toInt()))
      level=peak
      out.write(block,0,n)
     }
    }
   }catch(e:Exception){error=e.message?:"Recording interrupted"}
   finally{mic?.release();active=false;level=0;stopSelf(startId)}
  }
  return START_NOT_STICKY
 }
}
class Main:Activity(){
 companion object{init{System.loadLibrary("offscript")}}
 external fun engine(root:String,bin:String,q:String):String
 lateinit var web:WebView
 private var rendererLost=false
 val pool=Executors.newFixedThreadPool(4)
 val pending=mutableMapOf<Int,Int>()
 private lateinit var frame:FrameLayout
 private val updates by lazy { Updates(this) }
 var export=""
 var modelIndex=0
 val origin="https://offscript.invalid/"
 // The Rust engine opens the speech and writing libraries with dlopen.
 // This single-ABI APK stores them in place instead of extracting them at install time.
 private val engineDir by lazy { applicationInfo.sourceDir + "!/lib/arm64-v8a" }
 fun native(q:JSONObject)=JSONObject(engine(filesDir.path,engineDir,q.toString()))
 fun respond(n:Int,obj:JSONObject){runOnUiThread{if(!isDestroyed&&!rendererLost)web.evaluateJavascript("window.receive($n,"+obj.toString()+")",null)}}
 fun ok(n:Int,v:Any)=respond(n,JSONObject().put("value",v))
 fun fail(n:Int,s:String)=respond(n,JSONObject().put("error",s))
 fun launchAction(i:Intent)=when(i.action){"app.offscript.QUICK"->"quick";"open"->i.getStringExtra("id")?:"";else->""}
 override fun onNewIntent(i:Intent){super.onNewIntent(i);if(rendererLost){setIntent(i);recreate();return};web.evaluateJavascript("window.route && route("+JSONObject.quote(launchAction(i))+")",null)}
 override fun onCreate(b:Bundle?){
  super.onCreate(b)
  web=WebView(this)
  frame=FrameLayout(this)
  frame.addView(web)
  if(Build.VERSION.SDK_INT>=30){
   window.setDecorFitsSystemWindows(false)
   frame.setOnApplyWindowInsetsListener { v,w ->
    val safe=w.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
    v.setPadding(safe.left,safe.top,safe.right,safe.bottom)
    val height=if(w.isVisible(WindowInsets.Type.ime())) w.getInsets(WindowInsets.Type.ime()).bottom else 0
    reportKeyboard(height)
    WindowInsets.CONSUMED
   }
  }else{
   // On older Android versions adjustResize sizes the WebView for the IME.
   frame.setOnApplyWindowInsetsListener { v,w ->
    v.setPadding(w.systemWindowInsetLeft,w.systemWindowInsetTop,w.systemWindowInsetRight,w.systemWindowInsetBottom)
    reportKeyboard(if(w.systemWindowInsetBottom > 120*resources.displayMetrics.density) w.systemWindowInsetBottom else 0)
    w.consumeSystemWindowInsets()
   }
  }
  setContentView(frame)
  applyBars(appearanceMode())
  frame.requestApplyInsets()
  if(Build.VERSION.SDK_INT>=33){
   onBackInvokedDispatcher.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT){navigateBack()}
  }
  web.settings.apply{javaScriptEnabled=true;domStorageEnabled=true;allowFileAccess=false;allowContentAccess=false;mediaPlaybackRequiresUserGesture=false}
  web.webViewClient=object:WebViewClient(){
   override fun onPageFinished(v:WebView,url:String){frame.requestApplyInsets()}
   override fun onRenderProcessGone(v:WebView,detail:RenderProcessGoneDetail):Boolean {
    rendererLost=true
    frame.removeView(v)
    v.destroy()
    if(!isFinishing&&!isDestroyed){
     // Do not enter a restart loop if a faulty system WebView keeps crashing.
     val message=if(detail.didCrash()) "Android WebView stopped unexpectedly." else "Android closed the notes view to free memory."
     AlertDialog.Builder(this@Main)
      .setTitle("Reopen Off Script?")
      .setMessage("$message Reopen to load your last saved notes. If this repeats, update Android System WebView.")
      .setPositiveButton("Reopen"){_,_->
       setIntent(Intent(this@Main,Main::class.java))
       recreate()
      }
      .setNegativeButton("Close"){_,_->finish()}
      .setCancelable(false).show()
    }
    return true
   }
   override fun shouldOverrideUrlLoading(v:WebView,r:WebResourceRequest)=true
   override fun shouldInterceptRequest(v:WebView,r:WebResourceRequest):WebResourceResponse{
    val path=r.url.toString().removePrefix(origin)
    if(r.url.toString().startsWith(origin)&&path.matches(Regex("[a-z0-9.-]+"))){
     val mime=when(path.substringAfterLast('.')){"html"->"text/html";"js"->"application/javascript";"woff2"->"font/woff2";"css"->"text/css";"png"->"image/png";else->"application/octet-stream"}
     try{return WebResourceResponse(mime,if(mime.startsWith("font")||mime.startsWith("image"))null else "UTF-8",assets.open(path))}catch(_:Exception){}
    }
    return WebResourceResponse("text/plain","utf-8",null)
   }
  }
  web.addJavascriptInterface(Bridge(),"Droid")
  web.loadUrl(origin+"index.html")
 }
 private fun reportKeyboard(px:Int){
  val imeDp=(px/resources.displayMetrics.density).toInt()
  web.post{if(!isDestroyed&&!rendererLost)web.evaluateJavascript("window.onImeChange && window.onImeChange($imeDp)",null)}
 }
 override fun onDestroy(){
  pool.shutdown()
  if(!rendererLost){
   frame.removeView(web)
   web.destroy()
  }
  super.onDestroy()
 }
 override fun onBackPressed()=navigateBack()
 private fun navigateBack(){if(rendererLost){finish();return};web.evaluateJavascript("window.goBack && goBack()"){if(it!="true")moveTaskToBack(true)}}
 fun permit(n:Int,code:Int,perm:String){
  if(checkSelfPermission(perm)==PackageManager.PERMISSION_GRANTED){ok(n,true);return}
  runOnUiThread{pending[code]=n;requestPermissions(arrayOf(perm),code)}
 }
 override fun onRequestPermissionsResult(code:Int,p:Array<out String>,result:IntArray){
  val n=pending.remove(code)?:return
  if(result.firstOrNull()==0)ok(n,true)else fail(n,"Permission denied. You can enable it in Android settings.")
 }
 fun partial(index:Int):Pair<File,JSONObject>{
  val spec=native(JSONObject().put("cmd","status")).getJSONArray("value").getJSONObject(index)
  return Pair(File(filesDir,spec.getString("name").substringBeforeLast('.')+".part"),spec)
 }
 override fun onActivityResult(code:Int,status:Int,data:Intent?){
  if(code==Updates.PERMISSION){updates.resumeInstall();return}
  val n=pending.remove(code)?:return
  val uri=data?.data
  if(status!=RESULT_OK||uri==null){fail(n,"Canceled");return}
  pool.execute{
   try{
    if(code==4){
     val file=partial(modelIndex).first
     contentResolver.openInputStream(uri)!!.use{src->file.outputStream().use{src.copyTo(it,262144)}}
     respond(n,native(JSONObject().put("cmd","verify").put("index",modelIndex)))
    }else if(code==6){
     val name=contentResolver.query(uri,arrayOf(OpenableColumns.DISPLAY_NAME),null,null,null)?.use{
      if(it.moveToFirst())it.getString(0) else null
     }?:"Imported note"
     val bytes=contentResolver.openInputStream(uri)!!.use{readLimited(it,8*1024*1024)}
     val text=bytes.decodeToString(throwOnInvalidSequence=true)
     ok(n,JSONObject().put("name",name).put("text",text))
    }else{contentResolver.openOutputStream(uri)!!.use{it.write(export.toByteArray())};ok(n,true)}
   }catch(e:Exception){fail(n,e.message?:"File error")}
  }
 }
 private val themePrefs by lazy {getSharedPreferences("appearance",MODE_PRIVATE)}
 private fun appearanceMode() = themePrefs.getString("appearance","system") ?: "system"
 private fun night() = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
 private fun applyBars(mode:String){
  val dark=mode=="dark" || (mode=="system" && night())
  val color=if(dark) 0xff161618.toInt() else 0xfffcfbf8.toInt()
  frame.setBackgroundColor(color)
  if(!rendererLost)web.setBackgroundColor(color)
  if(Build.VERSION.SDK_INT>=30){
   val mask=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
   window.insetsController?.setSystemBarsAppearance(if(dark) 0 else mask,mask)
   if(Build.VERSION.SDK_INT<35){
    window.statusBarColor=android.graphics.Color.TRANSPARENT
    window.navigationBarColor=android.graphics.Color.TRANSPARENT
   }
   window.isNavigationBarContrastEnforced=false
   return
  }
  window.statusBarColor=color
  window.navigationBarColor=color
  val flags=View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
  val current=window.decorView.systemUiVisibility
  window.decorView.systemUiVisibility=if(dark) current and flags.inv() else current or flags
 }
 override fun onConfigurationChanged(newConfig:Configuration){
  super.onConfigurationChanged(newConfig)
  applyBars(appearanceMode())
  if(!rendererLost)web.evaluateJavascript("if(typeof appearance !== 'undefined') appearance.render()",null)
 }
 inner class Bridge{
  @JavascriptInterface fun appearance():String=appearanceMode()
  @JavascriptInterface fun systemDark():Boolean=night()
  @JavascriptInterface fun bars(mode:String){
   if(mode!="system"&&mode!="dark"&&mode!="light")return
   if(appearanceMode()!=mode) themePrefs.edit().putString("appearance",mode).apply()
   runOnUiThread{if(!isDestroyed)applyBars(mode)}
  }
  @JavascriptInterface fun request(n:Int,s:String){
   pool.execute{
    try{
     val q=JSONObject(s);val cmd=q.getString("cmd")
     val id=q.optString("id").also{require(it.matches(Regex("[a-zA-Z0-9-]*")))}
     val index=q.optInt("index")
     when(cmd){
      "copy"->{getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Note",q.getString("text")));ok(n,true)}
      "launch"->ok(n,launchAction(intent))
      "free"->ok(n,filesDir.usableSpace)
      "mic"->permit(n,1,"android.permission.RECORD_AUDIO")
      "notify"->if(Build.VERSION.SDK_INT>=33)permit(n,2,"android.permission.POST_NOTIFICATIONS")else ok(n,true)
      "start"->{
       if(Recorder.active)throw IOException("Recording already active")
       startForegroundService(Intent(this@Main,Recorder::class.java).putExtra("id",id))
       for(j in 1..60){Thread.sleep(50);if(Recorder.active)break}
       if(!Recorder.active)throw IOException(Recorder.error.ifEmpty{"Microphone unavailable"})
       ok(n,true)
      }
      "pause"->{Recorder.paused=q.getBoolean("paused");ok(n,true)}
      "level"->ok(n,JSONObject().put("level",Recorder.level).put("active",Recorder.active).put("id",Recorder.key).put("paused",Recorder.paused).put("error",Recorder.error))
      "stop"->{Recorder.active=false;Recorder.worker?.join(2000);ok(n,true)}
      "play"->{val file=File(filesDir,"$id.pcm");val offset=q.getLong("offset");RandomAccessFile(file,"r").use{f->f.seek(offset);val bytes=ByteArray(minOf(262144L,f.length()-offset).toInt());f.readFully(bytes);ok(n,android.util.Base64.encodeToString(bytes,2))}}
      "alarm"->{if(!manager().areNotificationsEnabled()&&q.getJSONObject("alert").optString("status")=="saved")throw IOException("Enable notifications in Android settings");ok(n,schedule(q.getJSONObject("alert")))}
      "calendar"->{
       val a=q.getJSONObject("alert")
       val event=Intent(Intent.ACTION_INSERT).setData(CalendarContract.Events.CONTENT_URI).putExtra(CalendarContract.Events.TITLE,a.getString("title")).putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME,a.getLong("at")).putExtra(CalendarContract.EXTRA_EVENT_END_TIME,a.getLong("at")+60000L*a.getInt("duration")).putExtra(CalendarContract.Events.DESCRIPTION,a.optString("description"))
       runOnUiThread{try{startActivity(event);ok(n,true)}catch(_:Exception){fail(n,"No calendar app found. Save an .ics instead.")}}
      }
      "version"->ok(n,updates.version)
      "checkUpdate"->ok(n,updates.check())
      "installUpdate"->{
       updates.download(q.getString("version"))
       runOnUiThread{updates.install(n)}
      }
      "import","export","readNotes"->{
       val code=when(cmd){"import"->4;"readNotes"->6;else->5}
       val action=if(code==5)Intent.ACTION_CREATE_DOCUMENT else Intent.ACTION_OPEN_DOCUMENT
       modelIndex=index;export=q.optString("text")
       val pick=Intent(action).addCategory(Intent.CATEGORY_OPENABLE).setType(if(code!=5)"*/*" else q.optString("mime","text/plain"))
       if(code==6)pick.putExtra(Intent.EXTRA_MIME_TYPES,arrayOf("text/*","application/json","application/octet-stream"))
       if(code==5)pick.putExtra(Intent.EXTRA_TITLE,q.optString("name"))
       runOnUiThread{pending[code]=n;try{startActivityForResult(pick,code)}catch(_:Exception){fail(n,"No file picker found")}}
      }
      "download"->{
       val(file,spec)=partial(index)
       if(file.length()<spec.getLong("size")){
        val conn=URL(spec.getString("url")).openConnection() as HttpURLConnection
        conn.readTimeout=60000;conn.connectTimeout=20000
        if(file.exists())conn.setRequestProperty("Range","bytes="+file.length()+"-")
        conn.inputStream.use{src->FileOutputStream(file,conn.responseCode==206).use{src.copyTo(it,262144)}}
        conn.disconnect()
       }
       respond(n,native(JSONObject().put("cmd","verify").put("index",index)))
      }
      else->respond(n,native(q))
     }
    }catch(e:Exception){fail(n,e.message?:"Operation failed")}
   }
  }
 }
}
