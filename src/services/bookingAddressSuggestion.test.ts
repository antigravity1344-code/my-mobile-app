import { describe, expect, it, vi } from 'vitest';
vi.mock('react',()=>({useEffect:vi.fn(),useState:vi.fn()}));
vi.mock('../api/apiClient',()=>({apiFetch:vi.fn()}));
import { readAddressSuggestion } from './bookingAddressSuggestion';
describe('offline address suggestion',()=>{
  it('accepts a bounded approximate street, not a purported exact address',()=>{
    expect(readAddressSuggestion({street:'Road',nearbyArea:null,distanceMeters:5,approximate:true})).toEqual({street:'Road',nearbyArea:null,distanceMeters:5});
    expect(readAddressSuggestion({street:'Road',nearbyArea:null,distanceMeters:101,approximate:true})).toBeNull();
    expect(readAddressSuggestion({street:'Road',nearbyArea:null,distanceMeters:5,approximate:false})).toBeNull();
    expect(readAddressSuggestion(null)).toBeNull();
  });
});
