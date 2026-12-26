# Concept layers

`splitLayers` in [index.ts](index.ts) turns a concept, each layer's coverage and
a method's fills into the layers' pictures, so no method paints over a pixel
the concept shows. It is pure: it calls no provider, stores nothing and leaves
its inputs unchanged. [The plan](../../docs/plans/concept-layers.md) says who
calls it. Callers never copy it.

The front to back order is Foreground, Frame, symbols, Panel, Background. A
method that separates no Frame or Panel leaves it out.

## Compositing rules

- **Values.** Stored 8-bit sRGB values are blended with straight alpha, with no
  linear-light conversion, as the [worker's composite](../scene/composite.ts)
  does. A pixel is computed in floating point and rounded once, half up.
- **Coverage** of 254 or more counts as 255, after any scaling.
- **Scaling.** A picture of another size is stretched to the concept's size with
  bilinear sampling at pixel centers, in integer weights. It never leaves the
  range of its source, so a resize adds no halo. A four-channel fill is
  weighted by its alpha, so its clear pixels add no color. It is meant for
  enlarging: a much larger picture would alias.
- **Colors.** A layer that nothing in front covers takes the concept's pixel. The
  frontmost layer that covers a pixel gets the color that brings the stack back
  to the concept's pixel, clamped to 0 to 255. Every layer behind it takes the
  method's fill. A layer's clear pixels are zero.
- **Reel mask.** Where it is 255, the Frame is cleared and the layer behind the
  symbols (the Panel, or else the Background) takes the panel. A separated
  Panel covers at least as much as the mask. Along the soft edge, that layer
  mixes into the panel by the mask's value, and any layer in front is solved
  against the mix.
- **Panel color.** Without `panelFill`, the panel is the median color of the
  concept just inside the mask's edge, skipping pixels that the Foreground or
  Frame covers.

## Measures

The layers are drawn without symbols and compared with the concept where the
reel mask is 0.

A soft edge over coverage `a` of 255 and a color `u` behind it can only reach
`round(u × (1 − a/255))` to `round(a + u × (1 − a/255))`. Where the concept is
more than 1 level outside that range in any channel, no color keeps the
1-level rule, and the pixel counts as `clamped`. Any other difference above 1
level counts as `faults`. `over10` is the share of compared pixels that differ
by more than 10 levels, clamped ones included.

A faint edge over a fill far from the concept is the usual clamped case. Tight
coverage, or a fill that matches the concept near the edge, avoids it.

`transparentBackground` counts Background pixels that a method's see-through
background or background fill left short of opaque. `frameInReelArea` counts
Frame pixels left where the reel mask is 255.
