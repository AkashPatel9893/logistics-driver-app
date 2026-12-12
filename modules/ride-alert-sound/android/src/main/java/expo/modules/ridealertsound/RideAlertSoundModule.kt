package expo.modules.ridealertsound

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

/**
 * Native Android incoming-ride alert chime (Uber/Rapido-style rising bell harmonics).
 * Synthesizes crisp 16-bit PCM in memory (zero fragile asset/raw-resource lookup), plays over
 * USAGE_NOTIFICATION_RINGTONE while ducking navigation audio cleanly, honors silent ringer mode,
 * and stops instantaneously on accept/decline/dismiss.
 */
class RideAlertSoundModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  private val executor = Executors.newSingleThreadExecutor()
  private val playGeneration = AtomicInteger(0)

  @Volatile private var activeTrack: AudioTrack? = null
  private var focusRequest: AudioFocusRequest? = null

  override fun definition() = ModuleDefinition {
    Name("RideAlertSound")

    Function("play") { priority: Boolean, repeat: Boolean ->
      startPlayback(priority = priority, repeat = repeat)
    }

    Function("stop") {
      stopPlayback()
    }

    OnDestroy {
      stopPlayback()
      executor.shutdownNow()
    }
  }

  private fun startPlayback(priority: Boolean, repeat: Boolean) {
    val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    if (audioManager.ringerMode != AudioManager.RINGER_MODE_NORMAL) return

    val generation = playGeneration.incrementAndGet()
    releaseTrack()

    executor.execute {
      if (playGeneration.get() != generation) return@execute
      requestTransientDuckFocus(audioManager)
      try {
        val pcm = synthesizeChimePcm(priority)
        val maxLoops = if (repeat) 6 else 1
        val pauseMs = if (priority) 1400L else 2100L

        for (loop in 0 until maxLoops) {
          if (playGeneration.get() != generation) break
          playPcmOnce(pcm, generation)
          if (loop < maxLoops - 1 && playGeneration.get() == generation) {
            try {
              Thread.sleep(pauseMs)
            } catch (_: InterruptedException) {
              break
            }
          }
        }
      } finally {
        if (playGeneration.get() == generation) {
          abandonAudioFocus(audioManager)
        }
      }
    }
  }

  private fun stopPlayback() {
    playGeneration.incrementAndGet()
    releaseTrack()
    val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    if (audioManager != null) abandonAudioFocus(audioManager)
  }

  private fun releaseTrack() {
    val track = activeTrack
    activeTrack = null
    if (track != null) {
      try {
        if (track.playState == AudioTrack.PLAYSTATE_PLAYING) {
          track.pause()
          track.flush()
          track.stop()
        }
      } catch (_: Throwable) {
        // Already stopped.
      }
      try {
        track.release()
      } catch (_: Throwable) {
        // Ignore cleanup fault.
      }
    }
  }

  private fun playPcmOnce(pcm: ShortArray, generation: Int) {
    if (playGeneration.get() != generation) return
    val sampleRate = SAMPLE_RATE
    val attrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val format = AudioFormat.Builder()
      .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
      .setSampleRate(sampleRate)
      .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
      .build()

    val bufferBytes = pcm.size * 2
    val track = AudioTrack.Builder()
      .setAudioAttributes(attrs)
      .setAudioFormat(format)
      .setBufferSizeInBytes(bufferBytes)
      .setTransferMode(AudioTrack.MODE_STATIC)
      .build()

    activeTrack = track
    try {
      track.write(pcm, 0, pcm.size)
      if (playGeneration.get() != generation) return
      track.play()
      val durationMs = (pcm.size * 1000L) / sampleRate
      val startedAt = System.currentTimeMillis()
      while (playGeneration.get() == generation && System.currentTimeMillis() - startedAt < durationMs + 40L) {
        try {
          Thread.sleep(25L)
        } catch (_: InterruptedException) {
          break
        }
      }
    } catch (_: Throwable) {
      // Ignore audio hardware interruption.
    } finally {
      if (activeTrack === track) activeTrack = null
      try {
        track.stop()
      } catch (_: Throwable) {}
      try {
        track.release()
      } catch (_: Throwable) {}
    }
  }

  private fun requestTransientDuckFocus(audioManager: AudioManager) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val attrs = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
      val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
        .setAudioAttributes(attrs)
        .build()
      focusRequest = req
      audioManager.requestAudioFocus(req)
    }
  }

  private fun abandonAudioFocus(audioManager: AudioManager) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val req = focusRequest ?: return
      focusRequest = null
      audioManager.abandonAudioFocusRequest(req)
    }
  }

  /**
   * Synthesizes a warm rising major bell chime (16-bit mono PCM @ 44.1 kHz).
   * Standard: A5 -> C#6 -> E6. Priority: energetic double A5 -> E6 -> A6.
   */
  private fun synthesizeChimePcm(priority: Boolean): ShortArray {
    val notes = if (priority) {
      listOf(
        Triple(880.0, 0.0, 0.24),
        Triple(1318.5, 0.11, 0.24),
        Triple(1760.0, 0.22, 0.36),
        Triple(880.0, 0.52, 0.24),
        Triple(1318.5, 0.63, 0.24),
        Triple(1760.0, 0.74, 0.42),
      )
    } else {
      listOf(
        Triple(880.0, 0.0, 0.28),
        Triple(1108.73, 0.14, 0.30),
        Triple(1318.51, 0.28, 0.48),
      )
    }

    val totalDuration = if (priority) 1.2 else 0.82
    val totalSamples = (totalDuration * SAMPLE_RATE).toInt()
    val mix = DoubleArray(totalSamples)

    for ((freq, startSec, durSec) in notes) {
      val startSample = (startSec * SAMPLE_RATE).toInt()
      val count = (durSec * SAMPLE_RATE).toInt()
      val attackSamples = (0.008 * SAMPLE_RATE).toInt().coerceAtLeast(1)

      for (i in 0 until count) {
        val idx = startSample + i
        if (idx >= totalSamples) break
        val t = i.toDouble() / SAMPLE_RATE
        val attack = if (i < attackSamples) i.toDouble() / attackSamples else 1.0
        val decay = exp(-6.8 * t)
        val env = attack * decay
        val fundamental = sin(2.0 * PI * freq * t)
        val overtone = 0.22 * sin(2.0 * PI * (freq * 2.0) * t)
        val shimmer = 0.08 * sin(2.0 * PI * (freq * 3.0) * t)
        mix[idx] += env * (fundamental + overtone + shimmer) * 0.52
      }
    }

    val pcm = ShortArray(totalSamples)
    for (i in 0 until totalSamples) {
      val clamped = mix[i].coerceIn(-0.95, 0.95)
      pcm[i] = (clamped * Short.MAX_VALUE).toInt().toShort()
    }
    return pcm
  }

  companion object {
    private const val SAMPLE_RATE = 44100
  }
}
