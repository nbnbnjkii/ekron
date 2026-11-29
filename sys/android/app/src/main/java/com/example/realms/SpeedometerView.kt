package com.example.realms

import android.content.Context
import android.graphics.*
import android.view.View
import kotlin.math.*

/** Telemetry only: speed comes from native world displacement velocity, never from throttle. */
class SpeedometerView(context:Context):View(context) {
    private val paint=Paint(Paint.ANTI_ALIAS_FLAG)
    private var speed=0f
    private var gear=1
    init { isClickable=false;importantForAccessibility=IMPORTANT_FOR_ACCESSIBILITY_YES }
    fun update(kmh:Float,transmission:Int) {
        speed=if(kmh.isFinite())abs(kmh) else 0f;gear=transmission
        contentDescription="Скорость ${speed.roundToInt()} километров в час, ${if(gear<0) "задний ход" else "передача $gear"}"
        invalidate()
    }
    override fun onDraw(canvas:Canvas) {
        super.onDraw(canvas)
        canvas.save();canvas.scale(width/220f,height/108f)
        paint.style=Paint.Style.FILL
        paint.shader=LinearGradient(0f,0f,0f,108f,intArrayOf(0xe51b2a30.toInt(),0xf00b141b.toInt()),null,Shader.TileMode.CLAMP)
        canvas.drawRoundRect(1f,1f,219f,107f,19f,19f,paint);paint.shader=null
        paint.style=Paint.Style.STROKE;paint.strokeWidth=1f;paint.color=0x886a9695.toInt()
        canvas.drawRoundRect(1f,1f,219f,107f,19f,19f,paint);paint.style=Paint.Style.FILL
        paint.typeface=Typeface.create("sans-serif-medium",Typeface.NORMAL);paint.textAlign=Paint.Align.CENTER
        paint.textSize=51f;paint.color=Color.WHITE;canvas.drawText("%02d".format(java.util.Locale.US,speed.roundToInt()),102f,64f,paint)
        paint.textSize=11f;paint.color=0xffa9c2c6.toInt();canvas.drawText("КМ/Ч",104f,81f,paint)
        paint.color=0xff243b40.toInt();canvas.drawRoundRect(163f,28f,201f,65f,9f,9f,paint)
        paint.textSize=19f;paint.color=0xff8ce3c7.toInt();canvas.drawText(if(gear<0)"R" else gear.toString(),182f,54f,paint)
        paint.color=0xff263a42.toInt();canvas.drawRoundRect(22f,92f,198f,96f,2f,2f,paint)
        paint.color=0xff78dcc1.toInt();canvas.drawRoundRect(22f,92f,22f+176f*(speed/50f).coerceIn(0f,1f),96f,2f,2f,paint)
        canvas.restore()
    }
}
