import { GlLimitsSystem } from "pixi.js";

/**
 * By default PixiJS prepares every pixel to look up 16 textures, so it can
 * batch drawings. Here there are few cards and they are very large: with a
 * single texture per pixel there are a few more draw calls, but without a
 * graphics card it runs three times as fast.
 *
 * PixiJS has no option for this and reads it while starting, so it has to be
 * changed before the application is created.
 */
export const useOneTexturePerPixel = () => {
  Object.defineProperty(GlLimitsSystem.prototype, "maxBatchableTextures", {
    get: () => 1,
    set: () => {
      // PixiJS tries to set its own limit on start: it is ignored.
    },
  });
};
