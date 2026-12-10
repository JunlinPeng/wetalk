// Record one answer in memory. The service accepts 16 kHz mono PCM WAV.
(function (global) {
  "use strict";
  const rate = 16000;

  function wav(samples) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    view.setUint32(0, 0x52494646); // RIFF
    view.setUint32(4, buffer.byteLength - 8, true);
    view.setUint32(8, 0x57415645); // WAVE
    view.setUint32(12, 0x666d7420); // fmt
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    view.setUint32(36, 0x64617461); // data
    view.setUint32(40, samples.length * 2, true);
    samples.forEach((value, i) => {
      const clipped = Math.max(-1, Math.min(1, value));
      view.setInt16(44 + i * 2, Math.round(clipped * (clipped < 0 ? 32768 : 32767)), true);
    });
    return new Blob([buffer], {type: "audio/wav"});
  }

  // Prefer a quiet 20 ms frame near the two-minute boundary between requests.
  function chunkEnd(samples, start) {
    if (samples.length - start <= rate * 120) return samples.length;
    let end = start + rate * 118;
    let minimum = Infinity;
    for (let i = start + rate * 115; i < start + rate * 119; i += 320) {
      let energy = 0;
      for (let j = i; j < i + 320; j++) energy += samples[j] ** 2;
      if (energy < minimum) { minimum = energy; end = i + 160; }
    }
    return end;
  }

  function available() {
    return !!(navigator.mediaDevices?.getUserMedia && global.MediaRecorder && global.OfflineAudioContext &&
      global.WetalkLLM?.isPlatformMode());
  }

  function record() {
    const controller = new AbortController();
    let stream, recorder, stopped, chunks = [], recorderError;
    let finishing = false;
    function release() { stream?.getTracks().forEach(track => track.stop()); }
    function stop() {
      if (recorder?.state === "recording") recorder.stop();
      release();
    }
    const ready = navigator.mediaDevices.getUserMedia({audio: {channelCount: 1}}).then(input => {
      stream = input;
      if (finishing || controller.signal.aborted) { release(); throw new Error("Recording ended"); }
      try {
        recorder = new MediaRecorder(stream);
        stopped = new Promise(resolve => {
          recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
          recorder.onerror = () => { recorderError = true; release(); resolve(); };
          recorder.onstop = () => { release(); resolve(); };
        });
        recorder.start(1000);
      } catch (err) { release(); throw err; }
    });
    return {
      ready,
      cancel() { finishing = true; controller.abort(); stop(); chunks = []; },
      async finish(onPart) {
        finishing = true;
        if (!recorder) throw new Error("Microphone was not ready");
        stop();
        await stopped;
        controller.signal.throwIfAborted();
        if (recorderError || !chunks.length) throw new Error("No recording");
        const blob = new Blob(chunks, {type: recorder.mimeType});
        chunks = [];
        const decoder = new OfflineAudioContext(1, 1, rate);
        const decoded = await decoder.decodeAudioData(await blob.arrayBuffer());
        const samples = decoded.getChannelData(0);
        for (let start = 0; start < samples.length;) {
          controller.signal.throwIfAborted();
          const end = chunkEnd(samples, start);
          const text = await global.WetalkLLM.transcribe(wav(samples.subarray(start, end)), controller.signal);
          controller.signal.throwIfAborted();
          onPart(text.trim());
          start = end;
        }
      }
    };
  }
  global.WetalkSpeech = {available, record};
})(window);
