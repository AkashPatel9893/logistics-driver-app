package expo.modules.floatingbubble

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

// Unified RYNO Design System tokens (Kraft Sand + Elevated White + Ryno Orange)
private const val BRAND = 0xFFFF5A1F.toInt()
private const val BRAND_SOFT = 0xFFFFF3E6.toInt()
private const val BRAND_BORDER = 0xFFFDBA8C.toInt()
private const val GREEN = 0xFF16A34A.toInt()
private const val GREEN_SOFT = 0xFFDCFCE7.toInt()
private const val GREEN_TEXT = 0xFF15803D.toInt()
private const val GREEN_BORDER = 0xFF86EFAC.toInt()
private const val AMBER_SOFT = 0xFFFEF3C7.toInt()
private const val AMBER_TEXT = 0xFFB45309.toInt()
private const val AMBER_BORDER = 0xFFFCD34D.toInt()

private const val BG_PANEL = 0xFFFFFFFF.toInt()
private const val BG_SURFACE_MUTED = 0xFFF9F8F5.toInt()
private const val BG_CHIP = 0xFFF4F1EB.toInt()
private const val BORDER_WARM = 0xFFE7E2D8.toInt()
private const val DIVIDER_WARM = 0xFFEAE5DC.toInt()

private const val INK_PRIMARY = 0xFF141210.toInt()
private const val INK_SECONDARY = 0xFF6B655D.toInt()
private const val INK_MUTED = 0xFF9C948A.toInt()

private const val HEAD_DP = 52
private const val PANEL_WIDTH_DP = 312
private const val MAX_SCROLL_HEIGHT_DP = 340
private const val SHADOW_PAD_H_DP = 16
private const val SHADOW_PAD_TOP_DP = 14
private const val SHADOW_PAD_BOTTOM_DP = 20

/**
 * A draggable floating bubble drawn over other apps, styled with the RYNO Design System.
 *
 * - Collapsed: Compact floating RYNO icon with a live green online badge + elevated white status pill.
 * - Expanded: Clean elevated white card (no detached floating head) with header, compact live radar
 *   or rich offer/active-trip cards, and a full-width Ryno Orange CTA.
 */
@SuppressLint("ViewConstructor", "ClickableViewAccessibility")
internal class BubbleView(
  private val context: Context,
  private val onTap: (deepLink: String) -> Unit,
) {
  private val windowManager = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
  private val density = context.resources.displayMetrics.density
  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop

  private var isExpanded = false
  private var attached = false
  private var pulse: ObjectAnimator? = null
  private var radarPulse: ObjectAnimator? = null
  private var defaultDeepLink = "ryno-driver://home"
  private var lastCollapsedX = 0

  // ─── Head Views (Circular Draggable Bubble) ──────────────────────────

  private val ring = GradientDrawable().apply {
    shape = GradientDrawable.OVAL
    setColor(Color.WHITE)
    setStroke(dp(2), BRAND)
  }

  private val head = FrameLayout(context).apply {
    clipChildren = false
    clipToPadding = false

    val avatarCircle = FrameLayout(context).apply {
      background = ring
      elevation = dp(4).toFloat()
      val icon = ImageView(context).apply {
        setImageDrawable(context.packageManager.getApplicationIcon(context.packageName))
        scaleType = ImageView.ScaleType.CENTER_CROP
        clipToOutline = true
        outlineProvider = android.view.ViewOutlineProvider.BACKGROUND
        background = GradientDrawable().apply { shape = GradientDrawable.OVAL }
      }
      addView(icon, FrameLayout.LayoutParams(dp(HEAD_DP - 8), dp(HEAD_DP - 8), Gravity.CENTER))
    }
    addView(avatarCircle, FrameLayout.LayoutParams(dp(HEAD_DP), dp(HEAD_DP), Gravity.CENTER))

    // Live green online dot anchored to bottom-right of the bubble head
    val onlineDot = View(context).apply {
      background = circle(GREEN, dp(2), Color.WHITE)
      elevation = dp(5).toFloat()
    }
    addView(
      onlineDot,
      FrameLayout.LayoutParams(dp(13), dp(13), Gravity.BOTTOM or Gravity.END).apply {
        rightMargin = dp(1)
        bottomMargin = dp(1)
      },
    )
  }

  // ─── Collapsed Status Pill ──────────────────────────────────────────

  private val pillTitle = TextView(context).apply {
    setTextColor(INK_PRIMARY)
    setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
    typeface = Typeface.DEFAULT_BOLD
    maxLines = 1
    ellipsize = TextUtils.TruncateAt.END
  }

  private val pillSubtitle = TextView(context).apply {
    setTextColor(INK_SECONDARY)
    setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
    maxLines = 1
    ellipsize = TextUtils.TruncateAt.END
  }

  private val collapsedPill = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    gravity = Gravity.CENTER_VERTICAL
    setPadding(dp(12), dp(6), dp(12), dp(6))
    background = roundRect(BG_PANEL, dp(16).toFloat(), dp(1), BORDER_WARM)
    elevation = dp(4).toFloat()
    addView(pillTitle)
    addView(pillSubtitle)
  }

  private val headRow = LinearLayout(context).apply {
    orientation = LinearLayout.HORIZONTAL
    gravity = Gravity.CENTER_VERTICAL
    clipChildren = false
    clipToPadding = false
    addView(head, LinearLayout.LayoutParams(dp(HEAD_DP), dp(HEAD_DP)))
    addView(
      collapsedPill,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { leftMargin = dp(8) },
    )
  }

  // ─── Expanded Card / List Panel ─────────────────────────────────────

  private val contentList = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    gravity = Gravity.START
  }

  private class MaxHeightScrollView(context: Context, private val maxHeightPx: Int) : ScrollView(context) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
      val newHeightSpec = MeasureSpec.makeMeasureSpec(maxHeightPx, MeasureSpec.AT_MOST)
      super.onMeasure(widthMeasureSpec, newHeightSpec)
    }
  }

  private val scrollView = MaxHeightScrollView(context, dp(MAX_SCROLL_HEIGHT_DP)).apply {
    isVerticalScrollBarEnabled = false
    addView(
      contentList,
      FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.MATCH_PARENT,
        FrameLayout.LayoutParams.WRAP_CONTENT,
      ),
    )
  }

  private lateinit var panelHeaderBar: LinearLayout

  private val panel = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    visibility = View.GONE
    setPadding(dp(16), dp(14), dp(16), dp(16))
    background = roundRect(BG_PANEL, dp(22).toFloat(), dp(1), BORDER_WARM)
    elevation = dp(6).toFloat()
    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
      outlineAmbientShadowColor = 0x38141210
      outlineSpotShadowColor = 0x4D141210
    }

    // Panel Header: Brand Icon + RYNO Partner + ONLINE Pill + Close Button
    panelHeaderBar = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(0, 0, 0, dp(12))

      val brandIconWrap = FrameLayout(context).apply {
        background = circle(BG_SURFACE_MUTED, dp(1), BORDER_WARM)
        val miniIcon = ImageView(context).apply {
          setImageDrawable(context.packageManager.getApplicationIcon(context.packageName))
          scaleType = ImageView.ScaleType.CENTER_CROP
          clipToOutline = true
          outlineProvider = android.view.ViewOutlineProvider.BACKGROUND
          background = GradientDrawable().apply { shape = GradientDrawable.OVAL }
        }
        addView(miniIcon, FrameLayout.LayoutParams(dp(26), dp(26), Gravity.CENTER))
      }
      addView(brandIconWrap, LinearLayout.LayoutParams(dp(30), dp(30)))

      val brandTitle = TextView(context).apply {
        text = "RYNO Partner"
        setTextColor(INK_PRIMARY)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
        typeface = Typeface.DEFAULT_BOLD
        setPadding(dp(8), 0, 0, 0)
      }
      addView(brandTitle)

      val onlineBadge = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(7), dp(3), dp(8), dp(3))
        background = roundRect(GREEN_SOFT, dp(12).toFloat(), dp(1), GREEN_BORDER)
        val dot = View(context).apply {
          background = circle(GREEN)
        }
        addView(dot, LinearLayout.LayoutParams(dp(6), dp(6)))
        val badgeText = TextView(context).apply {
          text = "ONLINE"
          setTextColor(GREEN_TEXT)
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 9.5f)
          typeface = Typeface.DEFAULT_BOLD
          setPadding(dp(4), 0, 0, 0)
        }
        addView(badgeText)
      }
      addView(
        onlineBadge,
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.WRAP_CONTENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { leftMargin = dp(8) },
      )

      val spacer = View(context)
      addView(spacer, LinearLayout.LayoutParams(0, 0, 1f))

      val closeBtn = TextView(context).apply {
        text = "✕"
        setTextColor(INK_SECONDARY)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        typeface = Typeface.DEFAULT_BOLD
        gravity = Gravity.CENTER
        background = circle(BG_CHIP)
        setOnClickListener { collapse() }
      }
      addView(closeBtn, LinearLayout.LayoutParams(dp(30), dp(30)))
    }
    addView(panelHeaderBar)

    // Subtle warm divider between header and body
    addView(
      View(context).apply { setBackgroundColor(DIVIDER_WARM) },
      LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1)).apply {
        bottomMargin = dp(12)
      },
    )

    // Scrollable requests / job / idle content
    addView(
      scrollView,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ),
    )

    // Panel Footer: Full-width Ryno Orange pill CTA
    val panelFooter = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      setPadding(0, dp(12), 0, 0)

      val openAppBtn = TextView(context).apply {
        text = "Open RYNO app"
        setTextColor(Color.WHITE)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
        typeface = Typeface.DEFAULT_BOLD
        gravity = Gravity.CENTER
        setPadding(dp(16), dp(13), dp(16), dp(13))
        background = roundRect(BRAND, dp(14).toFloat())
        setOnClickListener {
          collapse()
          onTap(defaultDeepLink)
        }
      }
      addView(
        openAppBtn,
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ),
      )
    }
    addView(panelFooter)
  }

  private val root = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    gravity = Gravity.START
    clipChildren = false
    clipToPadding = false
    // Give hardware elevation shadows room to fade out cleanly inside the overlay surface bounds
    setPadding(dp(SHADOW_PAD_H_DP), dp(SHADOW_PAD_TOP_DP), dp(SHADOW_PAD_H_DP), dp(SHADOW_PAD_BOTTOM_DP))
    addView(headRow)
    addView(
      panel,
      LinearLayout.LayoutParams(dp(PANEL_WIDTH_DP), LinearLayout.LayoutParams.WRAP_CONTENT),
    )
    contentDescription = "RYNO Partner floating overlay"
  }

  private val params = WindowManager.LayoutParams(
    WindowManager.LayoutParams.WRAP_CONTENT,
    WindowManager.LayoutParams.WRAP_CONTENT,
    WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
      WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
    PixelFormat.TRANSLUCENT,
  ).apply {
    gravity = Gravity.TOP or Gravity.START
    x = dp(6) - dp(SHADOW_PAD_H_DP)
    y = (context.resources.displayMetrics.heightPixels * 0.3).toInt()
  }

  init {
    pillTitle.maxWidth = dp(156)
    pillSubtitle.maxWidth = dp(156)
    head.setOnTouchListener(DragListener())
    panelHeaderBar.setOnTouchListener(PanelDragListener())
    collapsedPill.setOnClickListener { toggleExpanded() }
  }

  // ─── Public API ─────────────────────────────────────────────────────

  /** Legacy single-string update, maintained for backwards compatibility. */
  fun updateLegacy(titleText: String, subtitleText: String, link: String, highlight: Boolean) {
    defaultDeepLink = link
    pillTitle.text = titleText
    pillSubtitle.text = subtitleText
    pillSubtitle.visibility = if (subtitleText.isEmpty()) View.GONE else View.VISIBLE
    ring.setStroke(dp(if (highlight) 3 else 2), if (highlight) BRAND else BORDER_WARM)
    setPulsing(highlight)
    renderIdleState(titleText, subtitleText)
  }

  /** Full rich update containing multiple offers, active job, and status. */
  fun updateData(jsonString: String) {
    try {
      val json = JSONObject(jsonString)
      val summaryTitle = json.optString("summaryTitle", "You're online")
      val summarySubtitle = json.optString("summarySubtitle", "Finding requests")
      defaultDeepLink = json.optString("defaultDeepLink", "ryno-driver://home")
      val highlight = json.optBoolean("highlight", false)
      val autoExpand = json.optBoolean("autoExpand", false)

      pillTitle.text = summaryTitle
      pillSubtitle.text = summarySubtitle
      pillSubtitle.visibility = if (summarySubtitle.isEmpty()) View.GONE else View.VISIBLE
      ring.setStroke(dp(if (highlight) 3 else 2), if (highlight) BRAND else BORDER_WARM)
      setPulsing(highlight)

      val offersArray = json.optJSONArray("offers") ?: JSONArray()
      val activeJobObj = json.optJSONObject("activeJob")

      rebuildListContent(offersArray, activeJobObj, summaryTitle, summarySubtitle)

      if (autoExpand) {
        expand()
      }
    } catch (_: Exception) {
      // Fallback gracefully on parsing issues
    }
  }

  fun attach() {
    if (attached) return
    windowManager.addView(root, params)
    attached = true
  }

  fun detach() {
    if (!attached) return
    setPulsing(false)
    stopRadarPulse()
    windowManager.removeView(root)
    attached = false
  }

  // ─── Expand / Collapse UI Behavior ──────────────────────────────────

  private fun toggleExpanded() {
    if (isExpanded) collapse() else expand()
  }

  private fun expand() {
    if (isExpanded) return
    isExpanded = true
    headRow.visibility = View.GONE
    panel.visibility = View.VISIBLE

    val screenWidth = context.resources.displayMetrics.widthPixels
    val screenHeight = context.resources.displayMetrics.heightPixels
    val panelWidth = min(dp(PANEL_WIDTH_DP), screenWidth - dp(24))
    panel.layoutParams = (panel.layoutParams as LinearLayout.LayoutParams).apply {
      width = panelWidth
    }

    lastCollapsedX = params.x
    val padH = dp(SHADOW_PAD_H_DP)
    if (lastCollapsedX + padH + dp(HEAD_DP) / 2 < screenWidth / 2) {
      params.x = dp(12) - padH
    } else {
      params.x = max(dp(12), screenWidth - panelWidth - dp(12)) - padH
    }

    val maxY = screenHeight - dp(MAX_SCROLL_HEIGHT_DP + 100)
    if (params.y > maxY) {
      params.y = maxY.coerceAtLeast(dp(36))
    }

    if (attached) {
      windowManager.updateViewLayout(root, params)
    }
  }

  private fun collapse() {
    if (!isExpanded) return
    isExpanded = false
    panel.visibility = View.GONE
    headRow.visibility = View.VISIBLE
    collapsedPill.visibility = View.VISIBLE

    snapToEdge()
  }

  // ─── Rendering List Content ─────────────────────────────────────────

  private fun rebuildListContent(
    offers: JSONArray,
    activeJob: JSONObject?,
    summaryTitle: String,
    summarySubtitle: String,
  ) {
    stopRadarPulse()
    contentList.removeAllViews()

    var hasItems = false

    // 1. Delivery Requests / Popups section
    if (offers.length() > 0) {
      hasItems = true
      val sectionHeader = TextView(context).apply {
        text = "NEW REQUESTS (${offers.length()})"
        setTextColor(BRAND)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
        typeface = Typeface.DEFAULT_BOLD
        setPadding(0, 0, 0, dp(8))
      }
      contentList.addView(sectionHeader)

      for (i in 0 until offers.length()) {
        val offer = offers.optJSONObject(i) ?: continue
        contentList.addView(buildOfferCard(offer))
      }
    }

    // 2. Active Job section
    if (activeJob != null) {
      hasItems = true
      val jobHeader = TextView(context).apply {
        text = "CURRENT DELIVERY"
        setTextColor(BRAND)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
        typeface = Typeface.DEFAULT_BOLD
        setPadding(0, dp(4), 0, dp(8))
      }
      contentList.addView(jobHeader)
      contentList.addView(buildJobCard(activeJob))
    }

    // 3. Idle / Searching state
    if (!hasItems) {
      renderIdleState(summaryTitle, summarySubtitle)
    }
  }

  private fun renderIdleState(title: String, subtitle: String) {
    stopRadarPulse()
    contentList.removeAllViews()

    // Compact horizontal live-status card in warm Kraft Sand
    val idleCard = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(14), dp(14), dp(14), dp(14))
      background = roundRect(BG_SURFACE_MUTED, dp(16).toFloat(), dp(1), BORDER_WARM)

      val radarContainer = FrameLayout(context)
      val halo = View(context).apply {
        background = circle(GREEN_SOFT)
      }
      radarContainer.addView(halo, FrameLayout.LayoutParams(dp(36), dp(36), Gravity.CENTER))

      val coreDot = View(context).apply {
        background = circle(GREEN, dp(2), Color.WHITE)
      }
      radarContainer.addView(coreDot, FrameLayout.LayoutParams(dp(14), dp(14), Gravity.CENTER))

      radarPulse = ObjectAnimator.ofPropertyValuesHolder(
        halo,
        android.animation.PropertyValuesHolder.ofFloat(View.SCALE_X, 0.85f, 1.15f),
        android.animation.PropertyValuesHolder.ofFloat(View.SCALE_Y, 0.85f, 1.15f),
        android.animation.PropertyValuesHolder.ofFloat(View.ALPHA, 0.95f, 0.45f),
      ).apply {
        duration = 1100
        repeatCount = ValueAnimator.INFINITE
        repeatMode = ValueAnimator.REVERSE
        start()
      }

      addView(radarContainer, LinearLayout.LayoutParams(dp(38), dp(38)))

      val textCol = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(12), 0, 0, 0)

        val titleView = TextView(context).apply {
          text = title.ifEmpty { "You're online" }
          setTextColor(INK_PRIMARY)
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
          typeface = Typeface.DEFAULT_BOLD
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
        }
        addView(titleView)

        val subtitleView = TextView(context).apply {
          text = subtitle.ifEmpty { "Looking for nearby requests…" }
          setTextColor(INK_SECONDARY)
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
          setPadding(0, dp(2), 0, 0)
          maxLines = 2
          ellipsize = TextUtils.TruncateAt.END
        }
        addView(subtitleView)
      }
      addView(
        textCol,
        LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
      )
    }
    contentList.addView(
      idleCard,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ),
    )
  }

  private fun buildOfferCard(offer: JSONObject): View {
    val deepLink = offer.optString("deepLink", defaultDeepLink)
    val earning = offer.optString("earning", "")
    val vehicleName = offer.optString("vehicleName", "Delivery")
    val orderNumber = offer.optString("orderNumber", "")
    val pickupAddress = offer.optString("pickupAddress", "")
    val dropAddress = offer.optString("dropAddress", "")
    val pickupDistance = offer.optString("pickupDistance", "")
    val tripDistance = offer.optString("tripDistance", "")
    val paymentModeLabel = offer.optString("paymentModeLabel", "")
    val paymentSplitNote = offer.optString("paymentSplitNote", "")
    val isPriority = offer.optBoolean("isPriority", false)

    fun label(text: String, sp: Float, color: Int, bold: Boolean = false) = TextView(context).apply {
      this.text = text
      setTextColor(color)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
      if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    fun stopRow(dotColor: Int, caption: String, address: String) = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      addView(View(context).apply { background = circle(dotColor) }, LinearLayout.LayoutParams(dp(9), dp(9)))
      val col = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(10), 0, 0, 0)
        addView(label(caption, 9.5f, INK_MUTED, true))
        addView(label(address, 12.5f, INK_PRIMARY, true).apply {
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
        })
      }
      addView(col, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    }

    val card = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(14), dp(14), dp(14), dp(14))
      background = roundRect(BG_SURFACE_MUTED, dp(16).toFloat(), dp(1), BRAND_BORDER)
      setOnClickListener { collapse(); onTap(deepLink) }

      if (isPriority) {
        val priorityBadge = label("PRIORITY", 9.5f, Color.WHITE, true).apply {
          setPadding(dp(8), dp(3), dp(8), dp(3))
          background = roundRect(BRAND, dp(10).toFloat())
        }
        addView(
          priorityBadge,
          LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
          ).apply { bottomMargin = dp(8) },
        )
      }

      // Total fare + vehicle / order / payment pill
      val top = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        val fareCol = LinearLayout(context).apply {
          orientation = LinearLayout.VERTICAL
          addView(label("TOTAL FARE", 10f, INK_MUTED, true))
          addView(label(earning, 24f, BRAND, true))
        }
        addView(fareCol, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        val meta = LinearLayout(context).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.END
          addView(label(vehicleName, 12f, INK_PRIMARY, true).apply {
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            maxWidth = dp(124)
          })
          addView(label("#$orderNumber", 10f, INK_SECONDARY))
          if (paymentModeLabel.isNotEmpty()) {
            val isPaidOnline =
              paymentModeLabel.equals("Paid online", ignoreCase = true) ||
                paymentModeLabel.equals("RYNO Wallet", ignoreCase = true)
            val pillBg = if (isPaidOnline) GREEN_SOFT else AMBER_SOFT
            val pillBorder = if (isPaidOnline) GREEN_BORDER else AMBER_BORDER
            val pillTextColor = if (isPaidOnline) GREEN_TEXT else AMBER_TEXT
            val paymentPill = label(paymentModeLabel, 10f, pillTextColor, true).apply {
              setPadding(dp(8), dp(2), dp(8), dp(2))
              background = roundRect(pillBg, dp(8).toFloat(), dp(1), pillBorder)
            }
            addView(
              paymentPill,
              LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
              ).apply { topMargin = dp(4) },
            )
          }
        }
        addView(meta)
      }
      addView(top)

      if (paymentSplitNote.isNotEmpty()) {
        val isWalletOnly = paymentModeLabel.equals("RYNO Wallet", ignoreCase = true)
        val splitPill = label(
          paymentSplitNote,
          10.5f,
          if (isWalletOnly) GREEN_TEXT else AMBER_TEXT,
          true,
        ).apply {
          setPadding(dp(9), dp(5), dp(9), dp(5))
          background = roundRect(
            if (isWalletOnly) GREEN_SOFT else AMBER_SOFT,
            dp(10).toFloat(),
            dp(1),
            if (isWalletOnly) GREEN_BORDER else AMBER_BORDER,
          )
        }
        addView(
          splitPill,
          LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
          ).apply { topMargin = dp(8) },
        )
      }

      // Pickup → drop route
      val route = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(0, dp(12), 0, dp(4))
        addView(stopRow(GREEN, "PICKUP", pickupAddress))
        addView(
          View(context).apply { setBackgroundColor(BORDER_WARM) },
          LinearLayout.LayoutParams(dp(2), dp(12)).apply {
            leftMargin = dp(4)
            topMargin = dp(2)
            bottomMargin = dp(2)
          },
        )
        addView(stopRow(BRAND, "DROP", dropAddress))
      }
      addView(route)

      // Distance chips
      val chips = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        setPadding(0, dp(8), 0, dp(10))
        for (text in listOf(pickupDistance, tripDistance)) {
          if (text.isEmpty()) continue
          addView(
            label(text, 11f, INK_SECONDARY, true).apply {
              setPadding(dp(9), dp(4), dp(9), dp(4))
              background = roundRect(BG_CHIP, dp(8).toFloat())
            },
            LinearLayout.LayoutParams(
              LinearLayout.LayoutParams.WRAP_CONTENT,
              LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { rightMargin = dp(6) },
          )
        }
      }
      addView(chips)

      val viewBtn = label("View & Accept", 13.5f, Color.WHITE, true).apply {
        gravity = Gravity.CENTER
        setPadding(dp(12), dp(11), dp(12), dp(11))
        background = roundRect(BRAND, dp(12).toFloat())
        setOnClickListener { collapse(); onTap(deepLink) }
      }
      addView(
        viewBtn,
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ),
      )
    }

    return LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(0, 0, 0, dp(8))
      addView(card)
    }
  }

  private fun buildJobCard(job: JSONObject): View {
    val deepLink = job.optString("deepLink", "${defaultDeepLink}active-delivery")
    val stageTitle = job.optString("stageTitle", "On a trip")
    val targetAddress = job.optString("targetAddress", "")
    val orderNumber = job.optString("orderNumber", "")
    val paymentSplitNote = job.optString("paymentSplitNote", "")

    val card = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(14), dp(12), dp(14), dp(12))
      background = roundRect(BRAND_SOFT, dp(16).toFloat(), dp(1), BRAND_BORDER)
      setOnClickListener { collapse(); onTap(deepLink) }

      val title = TextView(context).apply {
        text = if (orderNumber.isNotEmpty()) "$stageTitle · #$orderNumber" else stageTitle
        setTextColor(INK_PRIMARY)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
        typeface = Typeface.DEFAULT_BOLD
      }
      addView(title)

      if (targetAddress.isNotEmpty()) {
        val dest = TextView(context).apply {
          text = targetAddress
          setTextColor(INK_SECONDARY)
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
          setPadding(0, dp(3), 0, 0)
        }
        addView(dest)
      }

      if (paymentSplitNote.isNotEmpty()) {
        val splitView = TextView(context).apply {
          text = paymentSplitNote
          setTextColor(INK_PRIMARY)
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
          typeface = Typeface.DEFAULT_BOLD
          setPadding(0, dp(4), 0, 0)
        }
        addView(splitView)
      }

      val actionBtn = TextView(context).apply {
        text = "Open Active Trip"
        setTextColor(Color.WHITE)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
        typeface = Typeface.DEFAULT_BOLD
        setPadding(dp(12), dp(6), dp(12), dp(6))
        background = roundRect(BRAND, dp(10).toFloat())
        setOnClickListener { collapse(); onTap(deepLink) }
      }
      addView(
        actionBtn,
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.WRAP_CONTENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dp(8) },
      )
    }

    return LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(0, 0, 0, dp(8))
      addView(card)
    }
  }

  // ─── Helpers ────────────────────────────────────────────────────────

  private fun stopRadarPulse() {
    radarPulse?.cancel()
    radarPulse = null
  }

  private fun setPulsing(on: Boolean) {
    if (!on) {
      pulse?.cancel()
      pulse = null
      head.scaleX = 1f
      head.scaleY = 1f
      return
    }
    if (pulse != null) return
    pulse = ObjectAnimator.ofPropertyValuesHolder(
      head,
      android.animation.PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.1f),
      android.animation.PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.1f),
    ).apply {
      duration = 600
      repeatCount = ValueAnimator.INFINITE
      repeatMode = ValueAnimator.REVERSE
      start()
    }
  }

  private fun snapToEdge() {
    val screenWidth = context.resources.displayMetrics.widthPixels
    val padH = dp(SHADOW_PAD_H_DP)
    val headCenter = params.x + padH + dp(HEAD_DP) / 2
    val targetX = if (headCenter < screenWidth / 2) {
      dp(6) - padH
    } else {
      screenWidth - dp(HEAD_DP + 6) - padH
    }
    ValueAnimator.ofInt(params.x, targetX).apply {
      duration = 220
      interpolator = DecelerateInterpolator()
      addUpdateListener {
        if (!attached) return@addUpdateListener
        params.x = it.animatedValue as Int
        windowManager.updateViewLayout(root, params)
      }
      start()
    }
  }

  private fun dp(value: Int): Int = (value * density).toInt()

  private fun roundRect(bgColor: Int, cornerRadiusPx: Float, strokeWidthPx: Int = 0, strokeColor: Int = 0): GradientDrawable {
    return GradientDrawable().apply {
      shape = GradientDrawable.RECTANGLE
      setColor(bgColor)
      cornerRadius = cornerRadiusPx
      if (strokeWidthPx > 0) {
        setStroke(strokeWidthPx, strokeColor)
      }
    }
  }

  private fun circle(bgColor: Int, strokeWidthPx: Int = 0, strokeColor: Int = 0): GradientDrawable {
    return GradientDrawable().apply {
      shape = GradientDrawable.OVAL
      setColor(bgColor)
      if (strokeWidthPx > 0) {
        setStroke(strokeWidthPx, strokeColor)
      }
    }
  }

  // ─── Touch & Drag ───────────────────────────────────────────────────

  private inner class DragListener : View.OnTouchListener {
    private var startX = 0
    private var startY = 0
    private var touchX = 0f
    private var touchY = 0f
    private var dragging = false

    override fun onTouch(view: View, event: MotionEvent): Boolean {
      when (event.action) {
        MotionEvent.ACTION_DOWN -> {
          startX = params.x
          startY = params.y
          touchX = event.rawX
          touchY = event.rawY
          dragging = false
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = event.rawX - touchX
          val dy = event.rawY - touchY
          if (!dragging && (abs(dx) > touchSlop || abs(dy) > touchSlop)) {
            dragging = true
          }
          if (dragging) {
            params.x = startX + dx.toInt()
            params.y = (startY + dy.toInt()).coerceAtLeast(0)
            windowManager.updateViewLayout(root, params)
          }
        }
        MotionEvent.ACTION_UP -> {
          if (dragging) {
            if (!isExpanded) snapToEdge()
          } else {
            toggleExpanded()
          }
        }
      }
      return true
    }
  }

  private inner class PanelDragListener : View.OnTouchListener {
    private var startX = 0
    private var startY = 0
    private var touchX = 0f
    private var touchY = 0f
    private var dragging = false

    override fun onTouch(view: View, event: MotionEvent): Boolean {
      when (event.action) {
        MotionEvent.ACTION_DOWN -> {
          startX = params.x
          startY = params.y
          touchX = event.rawX
          touchY = event.rawY
          dragging = false
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = event.rawX - touchX
          val dy = event.rawY - touchY
          if (!dragging && (abs(dx) > touchSlop || abs(dy) > touchSlop)) {
            dragging = true
          }
          if (dragging) {
            params.x = startX + dx.toInt()
            params.y = (startY + dy.toInt()).coerceAtLeast(0)
            windowManager.updateViewLayout(root, params)
          }
        }
      }
      return dragging
    }
  }
}
