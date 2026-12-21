import json
import sys
import time
import wave
from piper_tts import PiperVoice
from supertonic import TTS

for engine in ("Piper", "Supertonic"):
    start = time.perf_counter()
    if engine == "Piper":
        model = PiperVoice.load("data/lessac.onnx")
    else:
        model = TTS(auto_download=False)
        style = model.get_voice_style(voice_name="M1")
    print(engine, "load ms", round(1000 * (time.perf_counter() - start)))
    for scene, text in json.loads(sys.argv[1]).items():
        path = f"data/auditions/{engine}-{scene}.wav"
        start = time.perf_counter()
        if engine == "Piper":
            with wave.open(path, "wb") as out:
                model.synthesize_wav(text, out)
        else:
            audio, _ = model.synthesize(text, voice_style=style, lang="en")
            model.save_audio(audio, path)
        elapsed = time.perf_counter() - start
        with wave.open(path) as recorded:
            print(engine, scene, "render ms", round(1000 * elapsed), "audio seconds",
                  round(recorded.getnframes() / recorded.getframerate(), 2))
