
# Art & Technical Design Document: Good Aesthetic

## 1. Core Rendering & Camera Pipeline

- **Strict 3D Geometry:** All characters, stages, and items must be built from 3D meshes with depth, volume, and normal maps; flat 2D sprites, paper-cutout shaders, and cel-shaded outlines are strictly prohibited.
- **2.5D Gameplay Plane:** Lock all character movement and hitboxes to a 2D X/Y gameplay plane while rendering the world in full 3D perspective.
- **Dynamic Camera:** Implement a smooth-tracking camera that dynamically zooms in during close-quarters combat and pulls out to frame all fighters plus the nearest blast zones.
- **Three-Point + Rim Lighting:** Use a warm directional key light, a cool ambient fill light, and a high-contrast fresnel rim light on all fighters to separate them cleanly from busy 3D backgrounds.
- **PBR Material Contrast:** Mix realistic surface textures (brushed metal, woven fabric, scuffed leather) with stylized, vibrant color palettes rather than flat, unshaded colors.

## 2. Fighter Visual & Animation Guidelines

- **Heroic Proportions:** Design fighters with distinct, readable silhouettes featuring slightly oversized hands, feet, and heads to ensure limbs are legible during fast motion.
- **Snappy Frame Data (No Tweening):** Eliminate slow, floaty ease-in/ease-out transitions; attacks must snap from a clear anticipation pose directly into active strike frames.
- **Hitlag (Freeze Frames):** Freeze both the attacker and defender for 3 to 15 frames upon impact, accompanied by a subtle micro-shake on the defender's mesh to sell physical weight.
- **Smear Frames & Trails:** Attach custom 3D ribbon trails and stretched mesh smears to fast-moving limbs and weapons during active hitbox frames.
- **Htiboxes:** Don't take shortcuts for hits, make the hitboxes move with the character's body parts while they attack rather than just one big hitbox that htis all at once. However, it is okay to optimize these hitboxes by using simple shapes
- **Expressive Facial Rigging:** - laterstage - Include distinct facial states for idle, attacking, taking heavy damage, and flying toward the blast zone.

## 3. Visual Effects (VFX) & Game Feel

- **Layered Impact Sparks:** Spawn multi-layered, high-saturation hit sparks (sharp geometric stars, shockwave rings, and directional streaks) at the exact collision point of every attack.
- **Smoke Trails & Launch Lines:** Emit thick, volumetric smoke plumes behind launched fighters, transitioning into fiery red/black lightning streaks when a hit will cross the blast zone.
- **Shield & Dodge Visuals:** Render shields as translucent, reflective 3D spheres that shrink and crack with use, rather than flat colored circles.
- **Blast Zone Explosions:** Trigger a massive, screen-bordering pillar of colored light and particle bursts whenever a fighter crosses the stage boundaries.

## 4. Stage & Environment Architecture

- **Foreground vs. Background Separation:** Keep playable platforms crisp, well-lit, and structurally distinct while applying subtle depth-of-field blur and atmospheric haze to background elements.
- **Grounded Contact Shadows:** Project dark, soft-edged drop shadows directly beneath fighters onto the nearest platform below them to aid spatial awareness during jumps.

## 5. UI & HUD Design

- **High-Contrast Slanted Typography:** Use bold, italicized, heavy-stroke fonts with metallic or textured fills for damage percentages and match announcements.
- **Bottom-Anchored Player Cards:** Display character portraits, series emblems, stock icons, and dynamic damage percentages (shifting from white to yellow, orange, and deep red) along the bottom edge of the screen.

## 6. Movement & Knockback

- **Hitlag:** 4 frames + 0.65 per percent of damage, capped at 15; smash-attack launching hits (not their pull ticks) freeze 25% longer; a hitbox may set its own freeze (multi-hit ticks that should land with weight). The defender shakes ±(2 + 0.5 × frames left) units while frozen.
- **Launches:** launch speed is 1.5× the knockback, then slows by 0.3 px/frame every airborne frame (only while rising, vertically); gravity is halved in hitstun. Hitting the floor in hitstun at 8 px/frame or faster bounces back up at half speed instead of landing.
- **Directional influence:** the launched fighter's stick turns the launch up to 15° toward it (only the part across the launch counts).
- **Jumps:** releasing jump before jumpsquat ends gives a short hop (0.7× jump speed, about half the height). Holding down past the apex fast-falls at 1.6× fall speed (not during an air stall or hitstun).
- **Input buffer:** an attack, special, jump or right-stick press that cannot come out yet is kept for 6 frames (hitlag does not count) and comes out on the first frame it can.
- **Body push:** fighters do not overlap; overlapping bodies are pushed apart up to 3 px/frame each, so running into someone pushes both at about half speed. Nobody is pushed off a ledge.
- **Speed:** every fighter runs across the main stage in under 3 seconds; reversing direction brakes and accelerates at once.
