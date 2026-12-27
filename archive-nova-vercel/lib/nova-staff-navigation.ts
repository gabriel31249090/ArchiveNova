/** UI visibility only. Destination authorization remains independent. */
export function staffNavigationRole(profile: {role?: unknown; status?: unknown}|null|undefined): 'ADMIN'|'MODERATOR'|null {
  if(profile?.status!=='ACTIVE')return null
  return profile.role==='ADMIN'||profile.role==='MODERATOR'?profile.role:null
}
