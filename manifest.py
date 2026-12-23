import json,urllib.request,sys,subprocess
M={}
for repo,rev,names in [
 ('cstr/thewhisper-large-v3-turbo-GGML','6ca65424f45f7b73365e2808cfa74d7d62cc3be8',{'as':'thewhisper-large-v3-turbo-q8_0.bin','ds':'thewhisper-large-v3-turbo-f16.bin'}),
 ('rzrmayur/Qwen3.5-2B-Q4_K_M-GGUF','cd4a48bb3ed1d58e34ae7d914278d2f67cef646f',{'aw':'Qwen3.5-2B-Q4_K_M.gguf'}),
 ('mradermacher/HumanQwen3.5-4B-GGUF','16ef705af79dc9ce40c4ec6fb8c7c9043858d399',{'dw':'HumanQwen3.5-4B.Q5_K_M.gguf'})]:
 base="https://huggingface.co/"
 d=json.loads(subprocess.check_output(['curl','-fsSL','--retry','3',base+'api/models/'+repo+'/revision/'+rev+'?blobs=true']))
 assert d['sha']==rev
 for key,name in names.items():
  x=next(x for x in d['siblings'] if x['rfilename']==name)
  M[key]=dict(name=name,url=base+repo+'/resolve/'+rev+'/'+name,size=x['size'],sha=x['lfs']['sha256'])
json.dump(M,open('models.json','w'),indent=2)
