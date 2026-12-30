import { answer } from '../services/assistant.service.js';
import { deliveryForDriver, saveLocation } from '../services/tracking.service.js';
import { ok } from '../utils/http.js';

export const trackInfo = async (req, res) => ok(res, await deliveryForDriver(req.valid.params.token));
export const trackUpdate = async (req, res) => ok(res, await saveLocation(req.valid.params.token, req.valid.body));
export const ask = async (req, res) => ok(res, await answer(req.user, req.valid.body));
