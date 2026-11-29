package com.example.realms

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.math.*

/** Procedural reference engine/tyres/bumps, rendered off the UI and GL threads. */
class VehicleAudio {
    private data class State(val enabled:Boolean=false,val rpm:Float=850f,val throttle:Float=0f,val skid:Float=0f,val bump:Float=0f)
    @Volatile private var state=State()
    @Volatile private var running=false
    @Volatile private var track:AudioTrack?=null
    private var worker:Thread?=null
    fun update(enabled:Boolean,rpm:Float,throttle:Float,skid:Float,bump:Float) {
        if(!rpm.isFinite()||!throttle.isFinite()||!skid.isFinite()||!bump.isFinite()) { state=State();return }
        state=State(enabled,rpm.coerceIn(850f,5000f),abs(throttle).coerceIn(0f,1f),skid.coerceIn(0f,1f),bump.coerceIn(0f,1f))
    }
    @Synchronized fun start() {
        if(worker?.isAlive==true)return
        running=true
        worker=Thread({ synthesize() },"Vehicle audio").apply { start() }
    }
    @Synchronized fun stop() {
        state=State();running=false
        // Blocking writes use short buffers; the worker owns and releases its AudioTrack.
        worker?.join(500)
        if(worker?.isAlive!=true)worker=null
    }
    private fun synthesize() {
        var audio:AudioTrack?=null
        try {
            val rate=32000
            val format=AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build()
            audio=AudioTrack.Builder().setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                .setAudioFormat(format).setTransferMode(AudioTrack.MODE_STREAM)
                .setBufferSizeInBytes(max(4096,AudioTrack.getMinBufferSize(rate,AudioFormat.CHANNEL_OUT_MONO,AudioFormat.ENCODING_PCM_16BIT))).build()
            track=audio
            if(audio.state!=AudioTrack.STATE_INITIALIZED)return
            audio.play()
            val samples=ShortArray(512)
            var phase=0.0;var subPhase=0.0;var gain=0.0;var rpm=850.0;var low=0.0;var bump=0.0;var bumpPhase=0.0
            var random=469
            var previous=State()
            while(running) {
                val target=state
                if(target!==previous){if(target.enabled)bump=max(bump,target.bump.toDouble());previous=target}
                for(i in samples.indices) {
                    rpm+=(target.rpm-rpm)*.0006
                    val wanted=if(target.enabled) .09+.09*target.throttle+rpm/70000 else 0.0
                    gain+=(wanted-gain)*.001
                    val f=max(18.0,rpm/30.0)
                    phase=(phase+f/rate)%1.0;subPhase=(subPhase+f*.5/rate)%1.0
                    val engine=(phase*2-1)*.5+(if(subPhase<.5).2 else -.2)
                    val cutoff=360+rpm*.3+target.throttle*900
                    val a=1-exp(-2*PI*cutoff/rate)
                    low+=(engine-low)*a
                    random=random*1664525+1013904223
                    val noise=((random ushr 8)/16777216.0)*2-1
                    bumpPhase+=2*PI*62/rate
                    val hit=bump*(sin(bumpPhase)*.22+noise*.12)
                    bump*=.9991
                    val tyre=if(target.enabled)noise*target.skid*.07 else 0.0
                    val sample=(low+sin(subPhase*2*PI)*.55)*gain+tyre+hit*gain
                    samples[i]=(tanh(sample)*24000).toInt().toShort()
                }
                var offset=0
                while(running&&offset<samples.size){val written=audio.write(samples,offset,samples.size-offset,AudioTrack.WRITE_BLOCKING);if(written<=0)return;offset+=written}
            }
        } catch (_:IllegalStateException) {
            // A lost audio route must not stop the game.
        } catch (_:IllegalArgumentException) {
            // Unsupported output configuration: leave audio silent.
        } finally {
            try { audio?.pause();audio?.flush() } catch (_:IllegalStateException) {}
            audio?.release();track=null
        }
    }
}
