import AVFoundation
import ExpoModulesCore

/// Native iOS incoming-ride bell chime via AVFoundation (respects mute switch & ducks navigation audio).
public class RideAlertSoundModule: Module {
  private var player: AVAudioPlayer?
  private var loopWorkItem: DispatchWorkItem?
  private var generation: Int = 0

  public func definition() -> ModuleDefinition {
    Name("RideAlertSound")

    Function("play") { (priority: Bool, repeatAlert: Bool) in
      DispatchQueue.main.async {
        self.startPlayback(priority: priority, repeatAlert: repeatAlert)
      }
    }

    Function("stop") {
      DispatchQueue.main.async {
        self.stopPlayback()
      }
    }

    OnDestroy {
      DispatchQueue.main.async {
        self.stopPlayback()
      }
    }
  }

  private func startPlayback(priority: Bool, repeatAlert: Bool) {
    stopPlayback()
    generation += 1
    let currentGen = generation

    do {
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.ambient, options: [.mixWithOthers, .duckOthers])
      try session.setActive(true)
    } catch {
      // Proceed best-effort even if session category cannot change.
    }

    let wavData = synthesizeChimeWav(priority: priority)
    let maxLoops = repeatAlert ? 6 : 1
    let interval: TimeInterval = priority ? 2.6 : 2.9

    func triggerLoop(_ remaining: Int) {
      guard self.generation == currentGen, remaining > 0 else { return }
      do {
        let p = try AVAudioPlayer(data: wavData)
        p.volume = 1.0
        p.prepareToPlay()
        p.play()
        self.player = p
      } catch {
        return
      }
      if remaining > 1 {
        let item = DispatchWorkItem { triggerLoop(remaining - 1) }
        self.loopWorkItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + interval, execute: item)
      }
    }

    triggerLoop(maxLoops)
  }

  private func stopPlayback() {
    generation += 1
    loopWorkItem?.cancel()
    loopWorkItem = nil
    player?.stop()
    player = nil
  }

  private func synthesizeChimeWav(priority: Bool) -> Data {
    let sampleRate = 44100
    let notes: [(Double, Double, Double)] = priority
      ? [
          (880.0, 0.0, 0.24),
          (1318.5, 0.11, 0.24),
          (1760.0, 0.22, 0.36),
          (880.0, 0.52, 0.24),
          (1318.5, 0.63, 0.24),
          (1760.0, 0.74, 0.42),
        ]
      : [
          (880.0, 0.0, 0.28),
          (1108.73, 0.14, 0.30),
          (1318.51, 0.28, 0.48),
        ]

    let totalDuration = priority ? 1.2 : 0.82
    let totalSamples = Int(totalDuration * Double(sampleRate))
    var mix = [Double](repeating: 0.0, count: totalSamples)

    for (freq, startSec, durSec) in notes {
      let startSample = Int(startSec * Double(sampleRate))
      let count = Int(durSec * Double(sampleRate))
      let attackSamples = max(1, Int(0.008 * Double(sampleRate)))

      for i in 0..<count {
        let idx = startSample + i
        if idx >= totalSamples { break }
        let t = Double(i) / Double(sampleRate)
        let attack = i < attackSamples ? Double(i) / Double(attackSamples) : 1.0
        let env = attack * exp(-6.8 * t)
        let fundamental = sin(2.0 * Double.pi * freq * t)
        let overtone = 0.22 * sin(2.0 * Double.pi * (freq * 2.0) * t)
        let shimmer = 0.08 * sin(2.0 * Double.pi * (freq * 3.0) * t)
        mix[idx] += env * (fundamental + overtone + shimmer) * 0.52
      }
    }

    var pcmBytes = Data(capacity: totalSamples * 2)
    for sample in mix {
      let clamped = max(-0.95, min(0.95, sample))
      var int16 = Int16(clamped * Double(Int16.max)).littleEndian
      withUnsafeBytes(of: &int16) { pcmBytes.append(contentsOf: $0) }
    }

    var wav = Data(capacity: 44 + pcmBytes.count)
    func appendUInt32(_ value: UInt32) {
      var v = value.littleEndian
      withUnsafeBytes(of: &v) { wav.append(contentsOf: $0) }
    }
    func appendUInt16(_ value: UInt16) {
      var v = value.littleEndian
      withUnsafeBytes(of: &v) { wav.append(contentsOf: $0) }
    }

    let dataSize = UInt32(pcmBytes.count)
    wav.append("RIFF".data(using: .ascii)!)
    appendUInt32(36 + dataSize)
    wav.append("WAVE".data(using: .ascii)!)
    wav.append("fmt ".data(using: .ascii)!)
    appendUInt32(16) // PCM chunk size
    appendUInt16(1)  // PCM format
    appendUInt16(1)  // Mono
    appendUInt32(UInt32(sampleRate))
    appendUInt32(UInt32(sampleRate * 2))
    appendUInt16(2)  // Block align
    appendUInt16(16) // Bits per sample
    wav.append("data".data(using: .ascii)!)
    appendUInt32(dataSize)
    wav.append(pcmBytes)
    return wav
  }
}
