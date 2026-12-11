/**
 * Thin re-export shim so tools/check can bundle the weather rules with esbuild
 * without pulling in the app, the DOM or Three.
 */

export { Weather, weather, WEATHER_STATES, WIND_MIN, WIND_MAX } from '../../src/game/weather';
export type { WeatherState } from '../../src/game/weather';
export { rainSpot, puddleSpot } from '../../src/game/rain';
