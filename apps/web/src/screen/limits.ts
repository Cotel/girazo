import { GlLimitsSystem } from "pixi.js";

/**
 * Por defecto PixiJS prepara cada píxel para consultar 16 texturas y así juntar
 * dibujos. Aquí hay pocas cartas y muy grandes: con una sola textura por píxel
 * hay unas llamadas más, pero sin tarjeta gráfica va el triple de rápido.
 *
 * PixiJS no lo ofrece como opción y lo lee mientras arranca, así que hay que
 * cambiarlo antes de crear la aplicación.
 */
export const useOneTexturePerPixel = () => {
  Object.defineProperty(GlLimitsSystem.prototype, "maxBatchableTextures", {
    get: () => 1,
    set: () => {
      // PixiJS intenta poner su propio límite al arrancar: se ignora.
    },
  });
};
