// Reuse the renderer’s context so a capability check need not allocate a second one.
export function softwareRenderer(gl) {
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  return Boolean(info && /swiftshader|llvmpipe|softpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)));
}
