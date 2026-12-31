// Private stdin protocol: uint32 sample count followed by 16 kHz mono int16 PCM.
// One line per result. No audio files, network listener or cross-phrase text context.
#include "whisper.h"
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

int main(int argc, char **argv) {
    if (argc != 2) return 1;
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
#endif
    auto config = whisper_context_default_params();
    config.use_gpu = false;
    auto *ctx = whisper_init_from_file_with_params(argv[1], config);
    if (!ctx) return 2;
    auto params = whisper_full_default_params(WHISPER_SAMPLING_BEAM_SEARCH);
    params.language = "en";
    params.no_context = true;
    params.single_segment = true;
    params.print_progress = params.print_realtime = params.print_timestamps = false;
    params.temperature_inc = 0;
    params.max_tokens = 40;
    params.beam_search.beam_size = 3;
    params.n_threads = 4;
    std::puts("ready");
    std::fflush(stdout);
    uint32_t count;
    while (std::fread(&count, sizeof(count), 1, stdin) == 1) {
        if (count == 0 || count > 16000 * 8) break;
        std::vector<int16_t> pcm(count);
        if (std::fread(pcm.data(), sizeof(int16_t), count, stdin) != count) break;
        std::vector<float> samples(count);
        for (size_t i = 0; i < count; ++i) samples[i] = pcm[i] / 32768.0f;
        // 50 encoder frames per second, with extra silence for short utterances.
        params.audio_ctx = std::max(512, int(count / 320) + 96);
        if (whisper_full(ctx, params, samples.data(), int(count)) != 0) break;
        std::string text;
        for (int i = 0; i < whisper_full_n_segments(ctx); ++i)
            text += whisper_full_get_segment_text(ctx, i);
        for (char &ch : text) if (ch == '\n' || ch == '\r') ch = ' ';
        std::puts(text.c_str());
        std::fflush(stdout);
    }
    whisper_free(ctx);
    return 0;
}
