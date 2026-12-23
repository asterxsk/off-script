#include "crispasr.h"
#include "api.h"
API void* load(const char* path){
    whisper_log_set([](ggml_log_level,const char*,void*){},nullptr);
    auto params=whisper_context_default_params();
    params.use_gpu=false;
    return whisper_init_from_file_with_params(path,params);
}
API int run(void* handle,const float* x,int n,void* state,void (*emit)(void*,int,const char*)){
    auto ctx=(whisper_context*)handle;
    auto params=whisper_full_default_params(CRISPASR_SAMPLING_GREEDY);
    params.n_threads=4;
    params.language="auto";
    params.translate=false;
    params.no_context=true;
    params.print_progress=params.print_realtime=params.print_special=params.print_timestamps=false;
    if(whisper_full(ctx,params,x,n))return -1;
    for(int i=0;i<whisper_full_n_segments(ctx);i++)
        emit(state,10*whisper_full_get_segment_t0(ctx,i),whisper_full_get_segment_text(ctx,i));
    return 0;
}
API void release(void* handle){whisper_free((whisper_context*)handle);}
