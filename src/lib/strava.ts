export type Visibility = 'everyone' | 'followers_only' | 'only_me';

export type Activity = {
  id: number;
  name: string;
  distance: number;
  moving_time: number;
  elapsed_time: number;
  total_elevation_gain: number;
  type: string;
  sport_type: string;
  start_date: string;
  start_date_local: string;
  timezone: string;
  location_city: string | null;
  location_state: string | null;
  location_country: string | null;
  private: boolean;
  visibility: Visibility;
  trainer: boolean;
  commute: boolean;
  manual: boolean;
  description: string | null;
  average_speed: number;
  max_speed: number;
  has_kudoed: boolean;
  kudos_count: number;
  comment_count: number;
  athlete_count: number;
  photo_count: number;
  map: { id: string; summary_polyline: string | null } | null;
};

export type StravaTokens = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
};

export type StravaAthlete = {
  id: number;
  username: string | null;
  firstname: string;
  lastname: string;
};

export class StravaApiError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, body: unknown, message?: string) {
    super(message ?? `Strava API error ${status}`);
    this.name = 'StravaApiError';
    this.status = status;
    this.body = body;
  }
}

const OAUTH_AUTHORIZE = 'https://www.strava.com/oauth/authorize';
const OAUTH_TOKEN = 'https://www.strava.com/api/v3/oauth/token';
const API_BASE = 'https://www.strava.com/api/v3';
const DEFAULT_SCOPE = 'read,activity:read_all,activity:write';

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

async function ensureOk(res: Response): Promise<void> {
  if (!res.ok) {
    const body = await readBody(res);
    throw new StravaApiError(res.status, body);
  }
}

export function getAuthorizeUrl(opts: {
  clientId: string;
  redirectUri: string;
  scope?: string;
  state?: string;
}): string {
  const params = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: 'code',
    approval_prompt: 'auto',
    scope: opts.scope ?? DEFAULT_SCOPE,
  });
  if (opts.state) params.set('state', opts.state);
  return `${OAUTH_AUTHORIZE}?${params.toString()}`;
}

export async function exchangeCodeForTokens(opts: {
  clientId: string;
  clientSecret: string;
  code: string;
}): Promise<StravaTokens & { athlete: StravaAthlete }> {
  const body = new URLSearchParams({
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    code: opts.code,
    grant_type: 'authorization_code',
  });
  const res = await fetch(OAUTH_TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  await ensureOk(res);
  const data = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at: number;
    athlete: StravaAthlete;
  };
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at,
    athlete: data.athlete,
  };
}

export async function refreshTokens(opts: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<StravaTokens> {
  const body = new URLSearchParams({
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    refresh_token: opts.refreshToken,
    grant_type: 'refresh_token',
  });
  const res = await fetch(OAUTH_TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  await ensureOk(res);
  const data = (await res.json()) as StravaTokens;
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at,
  };
}

export async function listActivities(opts: {
  accessToken: string;
  page?: number;
  perPage?: number;
  before?: number;
  after?: number;
}): Promise<Activity[]> {
  const params = new URLSearchParams({
    per_page: String(opts.perPage ?? 200),
  });
  if (opts.page !== undefined) params.set('page', String(opts.page));
  if (opts.before !== undefined) params.set('before', String(opts.before));
  if (opts.after !== undefined) params.set('after', String(opts.after));
  const res = await fetch(`${API_BASE}/athlete/activities?${params.toString()}`, {
    headers: { authorization: `Bearer ${opts.accessToken}` },
  });
  await ensureOk(res);
  return (await res.json()) as Activity[];
}

export type ActivityStreams = {
  distance?: number[];
  time?: number[];
  altitude?: number[];
  heartrate?: number[];
  velocity_smooth?: number[];
  latlng?: [number, number][];
};

type StreamPayload = {
  [key: string]: { data: unknown[] } | undefined;
};

const DEFAULT_STREAM_KEYS = [
  'distance',
  'time',
  'altitude',
  'heartrate',
  'velocity_smooth',
  'latlng',
];

export async function fetchActivityStreams(opts: {
  accessToken: string;
  id: number;
  keys?: string[];
}): Promise<ActivityStreams> {
  const keys = (opts.keys ?? DEFAULT_STREAM_KEYS).join(',');
  const url = `${API_BASE}/activities/${opts.id}/streams?keys=${encodeURIComponent(keys)}&key_by_type=true`;
  const res = await fetch(url, {
    headers: { authorization: `Bearer ${opts.accessToken}` },
  });
  await ensureOk(res);
  const payload = (await res.json()) as StreamPayload;
  const out: ActivityStreams = {};
  if (payload.distance?.data) out.distance = payload.distance.data as number[];
  if (payload.time?.data) out.time = payload.time.data as number[];
  if (payload.altitude?.data) out.altitude = payload.altitude.data as number[];
  if (payload.heartrate?.data) out.heartrate = payload.heartrate.data as number[];
  if (payload.velocity_smooth?.data)
    out.velocity_smooth = payload.velocity_smooth.data as number[];
  if (payload.latlng?.data) out.latlng = payload.latlng.data as [number, number][];
  return out;
}

export async function updateActivity(opts: {
  accessToken: string;
  id: number;
  updates: Partial<{
    name: string;
    description: string;
    type: string;
    sport_type: string;
    commute: boolean;
    trainer: boolean;
    hide_from_home: boolean;
    gear_id: string;
    visibility: Visibility;
  }>;
}): Promise<Activity> {
  const res = await fetch(`${API_BASE}/activities/${opts.id}`, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${opts.accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(opts.updates),
  });
  await ensureOk(res);
  return (await res.json()) as Activity;
}

export type GearSummary = {
  id: string;
  primary: boolean;
  name: string;
  resource_state: number;
  distance: number;
};

export type AthleteWithGear = {
  id: number;
  firstname: string;
  lastname: string;
  bikes: GearSummary[];
  shoes: GearSummary[];
};

export async function fetchAthleteWithGear(opts: {
  accessToken: string;
}): Promise<AthleteWithGear> {
  const res = await fetch(`${API_BASE}/athlete`, {
    headers: { authorization: `Bearer ${opts.accessToken}` },
  });
  await ensureOk(res);
  const data = (await res.json()) as {
    id: number;
    firstname: string;
    lastname: string;
    bikes?: GearSummary[];
    shoes?: GearSummary[];
  };
  return {
    id: data.id,
    firstname: data.firstname,
    lastname: data.lastname,
    bikes: data.bikes ?? [],
    shoes: data.shoes ?? [],
  };
}

export type GearDetail = GearSummary & {
  brand_name?: string | null;
  model_name?: string | null;
  description?: string | null;
  frame_type?: number | null;
  retired?: boolean;
};

export async function fetchGearDetail(opts: {
  accessToken: string;
  gearId: string;
}): Promise<GearDetail> {
  const res = await fetch(`${API_BASE}/gear/${encodeURIComponent(opts.gearId)}`, {
    headers: { authorization: `Bearer ${opts.accessToken}` },
  });
  await ensureOk(res);
  return (await res.json()) as GearDetail;
}
