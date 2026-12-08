import { useEffect, useState } from 'react';
import { apiFetch } from '../api/apiClient';
import { normalizeSelectedLocation } from './bookingMapModel';
import type { AddressCoordinates } from '../types/booking';

export type AddressSuggestion = { street: string; nearbyArea: string | null; distanceMeters: number };
export function readAddressSuggestion(value: unknown): AddressSuggestion | null {
  if (!value || typeof value !== 'object') return null;
  const s = value as Record<string, unknown>;
  if (s.approximate !== true || typeof s.street !== 'string' || !s.street.trim() || s.street.length > 160 ||
    typeof s.distanceMeters !== 'number' || !Number.isFinite(s.distanceMeters) || s.distanceMeters < 0 || s.distanceMeters > 100 ||
    !(s.nearbyArea === null || (typeof s.nearbyArea === 'string' && s.nearbyArea.length <= 160))) return null;
  return { street:s.street.trim(), nearbyArea:s.nearbyArea as string|null, distanceMeters:s.distanceMeters };
}
export function useBookingAddressSuggestion(point: AddressCoordinates, enabled: boolean) {
  const valid = normalizeSelectedLocation(point);
  const lat=valid?.latitude, lon=valid?.longitude;
  const key=enabled && valid ? String(lat)+':'+String(lon) : '';
  const [state,setState]=useState<{key:string; loading:boolean; suggestion:AddressSuggestion|null}>({key:'',loading:false,suggestion:null});
  useEffect(()=>{
    if(!key)return;
    let live=true;
    setState({key,loading:true,suggestion:null});
    void apiFetch('/booking-map/reverse',{method:'POST',body:JSON.stringify({latitude:lat,longitude:lon})})
      .then(result=>{if(live)setState({key,loading:false,suggestion:result?.success===true?readAddressSuggestion(result.suggestion):null});})
      .catch(()=>{if(live)setState({key,loading:false,suggestion:null});});
    return ()=>{live=false;};
  },[key,lat,lon]);
  return state.key===key ? state : {key,loading:Boolean(key),suggestion:null};
}
