"""Touch and update UI tests with a deterministic Android bridge."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

src = (Path(__file__).resolve().parents[1] / "web/index.html").as_uri()
bridge = """
window.calls=[];
window.Droid={
 systemDark:()=>true,
 request(n,s){
  const q=JSON.parse(s);
  calls.push(q);
  if(q.cmd==='save')localStorage.setItem("state",JSON.stringify(q.state));
  const value={
   read: JSON.parse(localStorage.getItem("state")), status:[], level:{}, launch:"",
   version:"0.0.4", checkUpdate:window.fixture||{version:""},
   readNotes:window.input
  }[q.cmd];
  setTimeout(()=>receive(n,{value}),1);
 }
}
"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME"))
    page = b.new_page(is_mobile=True,has_touch=True,viewport={"width":360,"height":730})
    page.set_default_timeout(4500)
    errors=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(bridge)
    page.goto(src)
    def tap(name):
        page.get_by_role("button",name=name,exact=True).tap()
    def row(title):
        page.locator(".settings .entry").filter(has_text=title).locator("button").tap()
    def fits():
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.locator(".capture").first.wait_for()
    assert page.evaluate("getComputedStyle(document.querySelector('button')).webkitTapHighlightColor")=="rgba(0, 0, 0, 0)"
    for width in [320,360,390,430,740]:
        page.set_viewport_size({"width":width,"height":735})
        fits()
        page.locator(".entry button").first.tap()
        fits()
        assert page.locator("#editorDock .fab-record").is_visible()
        assert page.locator("#body.md-editor").is_visible()
        assert page.evaluate("document.querySelector('#editorDock').getBoundingClientRect().right <= innerWidth")
        tap("Note options")
        assert page.evaluate("goBack()")
        expect(page.locator("dialog")).not_to_be_visible()
        tap("Done")
        tap("Settings")
        fits()
        assert page.locator('[role=switch] svg').count()==0
        tap("Notes")
    page.set_viewport_size({"width":360,"height":720})
    tap("Settings")
    for label in ["Keep audio after transcription","Check automatically"]:
        switch=page.get_by_role("switch",name=label)
        switch.tap()
        expect(switch).to_have_attribute("aria-checked",str(label.startswith("Keep")).lower())
    page.reload()
    tap("Settings")
    expect(page.get_by_role("switch",name="Check automatically")).to_have_attribute("aria-checked","false")
    expect(page.get_by_role("switch",name="Keep audio after transcription")).to_have_attribute("aria-checked","true")
    assert not page.evaluate("calls.some(q=>q.cmd==='checkUpdate')")
    page.evaluate('window.fixture={version:"0.0.5",size:17000000}')
    row("Check for updates")
    tap("Cancel")
    assert not page.evaluate("calls.some(q=>q.cmd==='installUpdate')")
    row("Check for updates")
    tap("Download and install")
    page.wait_for_function("calls.some(q=>q.cmd==='installUpdate' && q.version==='0.0.5')")
    page.evaluate('window.input={name:"Draft.md",text:"# Trip\\n\\nJune <img onerror=fail()>"}')
    row("Import notes")
    tap("Import")
    page.get_by_text("Trip",exact=True).wait_for()
    assert not page.locator(".entry img").count()
    page.get_by_text("Trip",exact=True).tap()
    expect(page.locator("#body")).to_contain_text("<img onerror=fail()>")
    assert not page.locator("#body img").count()
    tap("Done")
    page.evaluate("""()=>{
      const n=db.notes[0];
      n.tasks=[{text:'Pack',done:true,id:0}];
      n.raw=[{text:'rain',ms:0}];n.clean={0:'Rain.'};
      n.clips=[{id:'local'}];n.pin=true;
      return save();
    }""")
    tap("Settings")
    row("Export notes")
    tap("Off Script archive (.json)")
    data=page.evaluate("JSON.parse(calls.find(q=>q.cmd==='export').text)")
    assert len(data["notes"])==1 and "clips" not in data["notes"][0]
    page.evaluate("""()=>{ window.input=calls.find(q=>q.cmd==='export'); db.notes=[]; return save() }""")
    row("Import notes")
    tap("Import")
    page.get_by_text("Trip",exact=True).wait_for()
    assert page.evaluate("db.notes[0].tasks[0].done && db.notes[0].pin && db.notes[0].clean[0]==='Rain.' && !db.notes[0].clips.length")
    tap("Settings")
    row("Import notes")
    expect(page.locator("#toast")).to_contain_text("already")
    page.evaluate('window.input={name:"bad.json",text:"{}"}')
    row("Import notes")
    expect(page.locator("#toast")).to_contain_text("valid Off Script archive")
    assert page.evaluate("db.notes.length")==1
    page.evaluate('window.input={name:"Todo.txt",text:"Bring an umbrella"}')
    row("Import notes")
    tap("Import")
    tap("Settings")
    row("Export notes")
    tap("Markdown (.md)")
    page.wait_for_function("calls.filter(q=>q.cmd==='export').length===2")
    md=page.evaluate("calls.filter(q=>q.cmd==='export').at(-1).text")
    assert "Bring an umbrella" in md and "[x] Pack" in md
    assert not errors,errors
    print("Passed mobile layouts, touch feedback, Back, switches, update prompts, file round trip, duplicate and malformed imports.")
    b.close()
