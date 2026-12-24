/* GENERATED from apps/mobile/constants/lightning.ts and utils/lightningChannelsBubbleLayout.ts */
"use strict";
const LIGHTNING_BUBBLE_CHART_BLEED_MARGIN_FRAC = 0.06;
const LIGHTNING_BUBBLE_CHART_LAYOUT_MAX_SIZE_PX = 520;
const LIGHTNING_BUBBLE_CHART_LAYOUT_MIN_SIZE_PX = 280;
const LIGHTNING_BUBBLE_CHART_BUBBLE_FILL = '#4F4F4F';
const LIGHTNING_BUBBLE_CHART_LOCAL_BUBBLE_FILL = '#949494';
const LIGHTNING_BUBBLE_CHART_HUB_FILL = '#FFFFFF';
const LIGHTNING_BUBBLE_CHART_PADDING_PX = 16;
const LIGHTNING_BUBBLE_CHART_SPOKE_GAP_PX = 10;
const LIGHTNING_BUBBLE_CHART_SPOKE_STROKE = '#A0A0A0';
const LIGHTNING_BUBBLE_CHART_SPOKE_STROKE_WIDTH = 1;
const LIGHTNING_BUBBLE_CHART_HIT_PAD_PX = 12;
const LIGHTNING_BUBBLE_CHART_LABEL_OFFSET_PERP_PX = 12;
const LIGHTNING_BUBBLE_CHART_LABEL_OUTWARD_PAST_REMOTE_PX = 44;
const LIGHTNING_BUBBLE_CHART_LABEL_MAX_WIDTH_PX = 120;
const LIGHTNING_BUBBLE_CHART_HUB_RADIUS_FRAC_OF_MIN_HALF = 0.2;
const LIGHTNING_BUBBLE_CHART_HUB_RADIUS_MIN_PX = 52;
const LIGHTNING_BUBBLE_CHART_HUB_RADIUS_MAX_PX = 88;
const LIGHTNING_BUBBLE_CHART_MIN_LOCAL_BUBBLE_PX = 4;
const LIGHTNING_BUBBLE_CHART_MAX_LOCAL_BUBBLE_PX = 36;
const LIGHTNING_BUBBLE_CHART_MIN_REMOTE_BUBBLE_PX = 3;
const LIGHTNING_BUBBLE_CHART_MAX_REMOTE_BUBBLE_PX = 30;
const LIGHTNING_BUBBLE_CHART_FIT_MARGIN_FRAC = 0.92;
const LIGHTNING_BUBBLE_CHART_MIN_AVAILABLE_RADIUS_PX = 40;
const LIGHTNING_BUBBLE_CHART_AMOUNT_ON_BUBBLE_FONT_PX = 9;
const LIGHTNING_BUBBLE_CHART_PEER_LABEL_FONT_PX = 10;
function scaleBubbleRadius(valueSats, maxSats, minR, maxR) {
    if (valueSats <= 0 || maxSats <= 0) {
        return minR;
    }
    const t = Math.sqrt(Math.min(1, valueSats / maxSats));
    return minR + t * (maxR - minR);
}
function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
}
function maxReachForChannel(hubR, rLocal, rRemote, spokeGap) {
    return hubR + 2 * rLocal + spokeGap + 2 * rRemote;
}
function buildLightningChannelsBubbleLayout(rows, canvasWidth, canvasHeight) {
    if (rows.length === 0) {
        return null;
    }
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    const halfMin = Math.min(canvasWidth, canvasHeight) / 2 - LIGHTNING_BUBBLE_CHART_PADDING_PX;
    const availableR = Math.max(LIGHTNING_BUBBLE_CHART_MIN_AVAILABLE_RADIUS_PX, halfMin * LIGHTNING_BUBBLE_CHART_FIT_MARGIN_FRAC);
    let hubR = clamp(halfMin * LIGHTNING_BUBBLE_CHART_HUB_RADIUS_FRAC_OF_MIN_HALF, LIGHTNING_BUBBLE_CHART_HUB_RADIUS_MIN_PX, LIGHTNING_BUBBLE_CHART_HUB_RADIUS_MAX_PX);
    const maxLocalSats = Math.max(0, ...rows.map((r) => Math.max(0, r.localSats)));
    const maxRemoteSats = Math.max(0, ...rows.map((r) => Math.max(0, r.remoteSats)));
    const n = rows.length;
    const rLocals = [];
    const rRemotes = [];
    for (let i = 0; i < n; i += 1) {
        const row = rows[i];
        rLocals.push(scaleBubbleRadius(row.localSats, maxLocalSats, LIGHTNING_BUBBLE_CHART_MIN_LOCAL_BUBBLE_PX, LIGHTNING_BUBBLE_CHART_MAX_LOCAL_BUBBLE_PX));
        rRemotes.push(scaleBubbleRadius(row.remoteSats, maxRemoteSats, LIGHTNING_BUBBLE_CHART_MIN_REMOTE_BUBBLE_PX, LIGHTNING_BUBBLE_CHART_MAX_REMOTE_BUBBLE_PX));
    }
    let gap = LIGHTNING_BUBBLE_CHART_SPOKE_GAP_PX;
    let maxReach = 0;
    for (let i = 0; i < n; i += 1) {
        const reach = maxReachForChannel(hubR, rLocals[i], rRemotes[i], gap);
        maxReach = Math.max(maxReach, reach);
    }
    if (maxReach > availableR && maxReach > 0) {
        const factor = availableR / maxReach;
        hubR *= factor;
        gap *= factor;
        for (let i = 0; i < n; i += 1) {
            rLocals[i] *= factor;
            rRemotes[i] *= factor;
        }
    }
    const totalInboundSats = rows.reduce((s, r) => s + Math.max(0, r.remoteSats), 0);
    const totalOutboundSats = rows.reduce((s, r) => s + Math.max(0, r.localSats), 0);
    const hub = {
        cx,
        cy,
        radius: hubR,
        totalInboundSats,
        totalOutboundSats
    };
    const channels = [];
    for (let i = 0; i < n; i += 1) {
        const row = rows[i];
        const angleRad = -Math.PI / 2 + (2 * Math.PI * i) / n;
        const ux = Math.cos(angleRad);
        const uy = Math.sin(angleRad);
        const px = -uy;
        const py = ux;
        const rL = rLocals[i];
        const rR = rRemotes[i];
        const localCx = cx + ux * (hubR + rL);
        const localCy = cy + uy * (hubR + rL);
        const remoteCx = cx + ux * (hubR + 2 * rL + gap + rR);
        const remoteCy = cy + uy * (hubR + 2 * rL + gap + rR);
        const spokeStartX = cx + ux * (hubR + 2 * rL);
        const spokeStartY = cy + uy * (hubR + 2 * rL);
        const spokeEndX = cx + ux * (hubR + 2 * rL + gap);
        const spokeEndY = cy + uy * (hubR + 2 * rL + gap);
        const labelOutward = rR + LIGHTNING_BUBBLE_CHART_LABEL_OUTWARD_PAST_REMOTE_PX;
        const midX = remoteCx +
            ux * labelOutward +
            px * LIGHTNING_BUBBLE_CHART_LABEL_OFFSET_PERP_PX;
        const midY = remoteCy +
            uy * labelOutward +
            py * LIGHTNING_BUBBLE_CHART_LABEL_OFFSET_PERP_PX;
        const minX = Math.min(localCx - rL, remoteCx - rR) - LIGHTNING_BUBBLE_CHART_HIT_PAD_PX;
        const maxX = Math.max(localCx + rL, remoteCx + rR) + LIGHTNING_BUBBLE_CHART_HIT_PAD_PX;
        const minY = Math.min(localCy - rL, remoteCy - rR) - LIGHTNING_BUBBLE_CHART_HIT_PAD_PX;
        const maxY = Math.max(localCy + rL, remoteCy + rR) + LIGHTNING_BUBBLE_CHART_HIT_PAD_PX;
        channels.push({
            angleRad,
            chanId: row.chanId,
            hitSlop: {
                height: maxY - minY,
                left: minX,
                top: minY,
                width: maxX - minX
            },
            label: { x: midX, y: midY },
            local: { cx: localCx, cy: localCy, r: rL },
            localSats: row.localSats,
            peerLabel: row.peerLabel,
            remote: { cx: remoteCx, cy: remoteCy, r: rR },
            remoteSats: row.remoteSats,
            spoke: {
                x1: spokeStartX,
                x2: spokeEndX,
                y1: spokeStartY,
                y2: spokeEndY
            },
            ux,
            uy
        });
    }
    return {
        canvasHeight,
        canvasWidth,
        channels,
        hub
    };
}
