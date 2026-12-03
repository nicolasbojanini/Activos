import { Linking } from 'react-native';

const REPO = 'nicolasbojanini/Activos';

export interface InfoActualizacion {
  disponible: boolean;
  tag: string;
  urlDescarga: string | null;
}

/**
 * Compara el build instalado (EXPO_PUBLIC_BUILD_ID, horneado por el
 * workflow de CI a partir del commit — ver build-android-apk.yml) contra el
 * último GitHub Release publicado, que cada build exitoso crea con el APK
 * como asset público. Solo avisa, nunca fuerza ni descarga sola: el
 * auditor decide cuándo instalar. Una falla (sin señal, rate limit de GitHub)
 * lanza error a propósito: react-query conserva el último resultado y vuelve a
 * intentar, en vez de guardar un "no hay actualización" que nunca se comprobó.
 */
// shortcut: GitHub limita 60 consultas/hora por IP; si muchas PDAs comparten red,
// servir la última versión desde nuestra API.
export async function verificarActualizacion(): Promise<InfoActualizacion | null> {
  const buildActual = process.env.EXPO_PUBLIC_BUILD_ID;
  if (!buildActual) return null;

  const respuesta = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`);
  if (!respuesta.ok) throw new Error(`GitHub respondió ${respuesta.status}`);
  const release = (await respuesta.json()) as {
    tag_name: string;
    assets: { name: string; browser_download_url: string }[];
  };

  const tagActual = `apk-${buildActual}`;
  if (release.tag_name === tagActual) {
    return { disponible: false, tag: release.tag_name, urlDescarga: null };
  }

  const apkAsset = release.assets.find((a) => a.name.endsWith('.apk'));
  return { disponible: true, tag: release.tag_name, urlDescarga: apkAsset?.browser_download_url ?? null };
}

export function abrirDescargaActualizacion(url: string) {
  void Linking.openURL(url);
}
