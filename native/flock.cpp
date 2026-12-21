// stdin: byte count + newline + UTF-8 template. fd 3 is the verified GGUF.
// stdout: ASCII records. The parent assembles token bytes before decoding UTF-8.
#include "llama.h"
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

constexpr int context = 1024, reserve = 128;
static void quiet(enum ggml_log_level, const char *, void *) {}

static bool process(llama_context *ctx, llama_batch_ext *batch, llama_token *ids, int count, int pos) {
    llama_batch_ext_clear(batch);
    for (int i = 0; i < count; ++i) {
        int idx = llama_batch_ext_add_token(batch, 0, ids[i]);
        llama_pos at = pos + i;
        if (idx < 0 || !llama_batch_ext_set_pos(batch, idx, &at)) return false;
    }
    return llama_batch_ext_set_output_logits(batch, count - 1, true)
        && !llama_process(ctx, LLAMA_PROCESS_TYPE_DECODE, batch);
}

static bool piece(const llama_vocab *vocab, llama_token id, bool special = false) {
    char bytes[4096];
    const int len = llama_token_to_piece(vocab, id, bytes, sizeof bytes, 0, special);
    if (len < 0) return false;
    for (int i = 0; i < len; ++i) printf("%02x", static_cast<unsigned char>(bytes[i]));
    return true;
}

// Inspect the actual distribution before greedy decoding. The four probabilities
// are normalized against the entire vocabulary, not just the displayed entries.
static bool inspect(llama_context *ctx, const llama_vocab *vocab, llama_token pick) {
    const float *scores = llama_get_logits_ith(ctx, -1);
    if (!scores || !std::isfinite(scores[pick])) return false;
    std::array<llama_token, 4> top = {pick, -1, -1, -1};
    const int size = llama_vocab_n_tokens(vocab);
    double sum = 0;
    for (int id = 0; id < size; ++id) {
        sum += std::exp(scores[id] - scores[pick]);
        if (id == pick || (top[3] >= 0 && scores[id] <= scores[top[3]])) continue;
        int place = 3;
        while (place > 1 && (top[place-1] < 0 || scores[id] > scores[top[place-1]])) {
            top[place] = top[place-1];
            --place;
        }
        top[place] = id;
    }
    if (!std::isfinite(sum) || sum <= 0) return false;
    for (auto id : top) {
        if (id < 0) return false;
        const double prob = std::exp(scores[id] - scores[pick]) / sum;
        printf("%c%d:%.9g:", id == pick ? '!' : ' ', id, prob);
        if (!piece(vocab, id, true)) return false;
    }
    putchar('\n');
    return true;
}

int main(int argc, char **argv) {
    const bool trace = argc == 2 && !std::strcmp(argv[1], "--tokens");
    setvbuf(stdout, nullptr, _IOLBF, 0);
    llama_log_set(quiet, nullptr);
    FILE *file = fdopen(3, "rb");
    if (!file || fseek(file, 0, SEEK_SET)) return 2;

    llama_backend_init();
    auto mp = llama_model_default_params();
    ggml_backend_dev_t devices[] = {nullptr};
    mp.devices = devices;
    mp.n_gpu_layers = 0;
    // Use the mapped quantized weights directly, without a large repacked copy.
    mp.use_extra_bufts = false;
    auto *model = llama_model_load_from_file_ptr(file, mp);
    if (!model) return 3;
    const auto *vocab = llama_model_get_vocab(model);
    auto cp = llama_context_default_params();
    cp.n_ctx = cp.n_batch = context;
    // Only the last position needs an output distribution for chat.
    cp.n_outputs_max = 1;
    cp.n_ubatch = 128;
    cp.n_threads = cp.n_threads_batch = 3;
    cp.offload_kqv = false;
    auto *ctx = llama_init_from_model(model, cp);
    if (!ctx) return 4;
    auto *batch = llama_batch_ext_init(ctx);
    if (!batch) return 5;

    puts("ready");
    char header[40];
    std::vector<llama_token> tokens(context - reserve);
    while (fgets(header, sizeof header, stdin)) {
        unsigned long bytes = strtoul(header, nullptr, 10);
        if (!bytes || bytes > 262144) return 6;
        std::string prompt(bytes, '\0');
        if (fread(prompt.data(), 1, bytes, stdin) != bytes) return 7;
        int n = llama_tokenize(vocab, prompt.data(), bytes, tokens.data(), tokens.size(), true, true);
        if (n < 0) {
            puts("long");
            continue;
        }
        if (!n || !process(ctx, batch, tokens.data(), n, 0)) return 8;
        auto *sampler = llama_sampler_init_greedy();
        int generated = 0;
        bool stopped = false;
        while (generated < reserve) {
            llama_token id = llama_sampler_sample(sampler, ctx, -1);
            if (llama_vocab_is_eog(vocab, id)) {
                stopped = true;
                break;
            }
            if (trace && !inspect(ctx, vocab, id)) return 9;
            putchar('+');
            if (!piece(vocab, id)) return 9;
            putchar('\n');
            ++generated;
            if (generated < reserve && !process(ctx, batch, &id, 1, n + generated - 1)) return 10;
        }
        llama_sampler_free(sampler);
        llama_memory_clear(llama_get_memory(ctx), true);
        printf("done %d %d %s\n", generated, n, stopped ? "stop" : "length");
    }
    llama_batch_ext_free(batch);
    llama_free(ctx);
    llama_model_free(model);
    llama_backend_free();
    fclose(file);
}
