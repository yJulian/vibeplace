const BLOOM_LEVELS = 6;

// Textures and bind groups that depend on the resolution.
// Pairs alternate every frame: one is written, the other holds the history.
export function createRenderTargets(device, { bind }, passes, buffers, gas, width, height) {
  const textures = [];
  const create = (format, usage, w = width, h = height) => {
    const texture = device.createTexture({
      size: [w, h],
      format,
      usage: GPUTextureUsage.TEXTURE_BINDING | usage,
    });
    textures.push(texture);
    return texture.createView();
  };
  const storage = () => create('rgba16float', GPUTextureUsage.STORAGE_BINDING);
  const attachment = (w, h) => create('rgba16float', GPUTextureUsage.RENDER_ATTACHMENT, w, h);
  const both = [0, 1];

  const gbuffer = both.map(() => create('rgba32uint', GPUTextureUsage.STORAGE_BINDING));
  const transport = both.map(() => [storage(), storage(), storage()]);
  const denoised = [storage(), storage(), storage()];
  const lit = attachment();
  const taa = both.map(() => attachment());
  const flames = attachment();
  const hdr = attachment();
  const bloom = Array.from({ length: BLOOM_LEVELS }, (_, i) =>
    attachment(Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))),
  );

  const { cells, lights, sparks } = buffers;
  return {
    views: { lit, taa, flames, hdr, bloom },
    groups: {
      gbuffer: both.map((i) => bind(passes.gbuffer, gbuffer[i], cells)),
      lighting: both.map((i) =>
        bind(passes.lighting, gbuffer[i], gbuffer[1 - i], ...transport[1 - i], ...transport[i], lights),
      ),
      denoise: both.map((i) => bind(passes.denoise, gbuffer[i], ...transport[i], ...denoised)),
      shade: both.map((i) => gas.map((g) => bind(passes.shade, gbuffer[i], ...denoised, g, lights, cells))),
      taa: both.map((i) => bind(passes.taa, gbuffer[i], lit, taa[1 - i])),
      flames: both.map((i) => gas.map((g) => bind(passes.flames, gbuffer[i], g))),
      sparks: both.map((i) => bind(passes.sparks, gbuffer[i], sparks)),
      composite: both.map((i) => gas.map((g) => bind(passes.composite, taa[i], flames, g))),
      bloomDown: bloom.map((_, i) => bind(passes.bloomDown, i ? bloom[i - 1] : hdr)),
      bloomUp: bloom.map((level) => bind(passes.bloomUp, level)),
      output: bind(passes.output, hdr, bloom[0]),
    },
    destroy: () => textures.forEach((texture) => texture.destroy()),
  };
}
