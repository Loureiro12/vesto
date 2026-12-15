import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Location from "expo-location";
import { useCallback } from "react";
import { climateFromTemperature, type Climate } from "@vesto/domain";

// Clima automático. A localização é opcional: sem permissão, o app segue com a
// escolha manual de clima. Quando há permissão, a posição é arredondada para
// uma casa decimal (cerca de 11 km) antes de sair do aparelho, e não é
// guardada em lugar nenhum: serve só para perguntar a temperatura.

const WEATHER_URL = process.env.EXPO_PUBLIC_WEATHER_URL ?? "https://api.open-meteo.com/v1/forecast";
const THIRTY_MINUTES = 30 * 60 * 1000;
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const POSITION_TIMEOUT = 10_000;

export type Weather = { temperatureC: number; climate: Climate };

export type WeatherState =
  /** Ainda não perguntamos: mostrar o convite para ativar. */
  | { status: "prompt" }
  /** O usuário negou; só os ajustes do sistema mudam isso. */
  | { status: "denied" }
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "ready"; weather: Weather };

const permissionKey = ["location-permission"] as const;
const weatherKey = ["weather"] as const;

/**
 * Em lugar fechado o Android pode nunca devolver a posição atual. Depois do
 * prazo, vale a última conhecida do dia: para a temperatura, basta.
 */
async function findPosition(): Promise<Location.LocationObject> {
  const recent = await Location.getLastKnownPositionAsync({ maxAge: THIRTY_MINUTES });
  if (recent) return recent;
  const current = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), POSITION_TIMEOUT)),
  ]);
  const position = current ?? (await Location.getLastKnownPositionAsync({ maxAge: TWELVE_HOURS }));
  if (!position) throw new Error("Localização indisponível.");
  return position;
}

async function fetchWeather(): Promise<Weather> {
  const position = await findPosition();
  const latitude = position.coords.latitude.toFixed(1);
  const longitude = position.coords.longitude.toFixed(1);
  const response = await fetch(`${WEATHER_URL}?latitude=${latitude}&longitude=${longitude}&current=temperature_2m`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Serviço de clima respondeu ${response.status}.`);
  const body = (await response.json()) as { current?: { temperature_2m?: unknown } };
  const temperature = body.current?.temperature_2m;
  if (typeof temperature !== "number" || !Number.isFinite(temperature)) throw new Error("Resposta de clima inválida.");
  return { temperatureC: Math.round(temperature), climate: climateFromTemperature(temperature) };
}

export function useWeather(): WeatherState & { enable: () => Promise<void> } {
  const client = useQueryClient();
  const permission = useQuery({ queryKey: permissionKey, queryFn: () => Location.getForegroundPermissionsAsync(), staleTime: 0 });
  const granted = permission.data?.granted === true;
  const weather = useQuery({ queryKey: weatherKey, queryFn: fetchWeather, enabled: granted, staleTime: THIRTY_MINUTES, retry: 1 });

  const enable = useCallback(async () => {
    await Location.requestForegroundPermissionsAsync();
    await client.invalidateQueries({ queryKey: permissionKey });
  }, [client]);

  let state: WeatherState;
  if (!permission.data) state = { status: "loading" };
  else if (!granted) state = permission.data.canAskAgain ? { status: "prompt" } : { status: "denied" };
  else if (weather.data) state = { status: "ready", weather: weather.data };
  else state = weather.isError ? { status: "unavailable" } : { status: "loading" };
  return { ...state, enable };
}
