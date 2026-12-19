"""One local inference process per narrator worker. No runtime downloads."""
import base64
import json
import sys
import numpy as np
from supertonic import TTS

tts = TTS(auto_download=False)
for line in sys.stdin.buffer:
    request = json.loads(line)
    style = tts.get_voice_style(voice_name=request["voice"])
    audio, _ = tts.synthesize(request["text"], voice_style=style,
                              speed=request["speed"], lang="en")
    print(json.dumps({"rate": tts.sample_rate, "audio": base64.b64encode(
        np.asarray(audio, dtype="<f4").tobytes()).decode("ascii")}), flush=True)
