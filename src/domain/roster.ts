import type { BroadcastTeam, MemberSlot, Side, TeamMember } from './types.ts';

export const MEMBER_SLOTS: MemberSlot[] = ['survivor-1','survivor-2','survivor-3','survivor-4','hunter-main','survivor-reserve','hunter-reserve','coach'];
export const starterSlot = (slot: MemberSlot) => slot !== 'coach' && !slot.endsWith('reserve');
export const normalizedName = (name: string) => name.trim().normalize('NFKC').toLowerCase();

/** Legacy five-name rosters are upgraded only when saved, never silently discarded. */
export function editorMembers(roster: BroadcastTeam): TeamMember[] {
  return MEMBER_SLOTS.map(slot => {
    const existing = roster.members?.find(m => m.slot === slot);
    if (existing) return { ...existing };
    const index = ['survivor-1','survivor-2','survivor-3','survivor-4'].indexOf(slot);
    return { slot, name: index >= 0 ? roster.survivorNames[index]! : slot === 'hunter-main' ? roster.hunterName : '', photoPath: index >= 0 ? roster.survivorPhotos?.[index] ?? '' : slot === 'hunter-main' ? roster.hunterPhoto ?? '' : '' };
  });
}
export function withMembers(roster: BroadcastTeam, members: TeamMember[]): BroadcastTeam {
  const present = members.filter(m => starterSlot(m.slot) || m.name.trim() || m.photoPath.trim()).map(m => ({ ...m }));
  const find = (slot: string) => present.find(m => m.slot === slot);
  return { ...roster, members: present,
    survivorNames: [1,2,3,4].map(i => find(`survivor-${i}`)?.name ?? '') as BroadcastTeam['survivorNames'],
    survivorPhotos: [1,2,3,4].map(i => find(`survivor-${i}`)?.photoPath ?? '') as NonNullable<BroadcastTeam['survivorPhotos']>,
    hunterName: find('hunter-main')?.name ?? '', hunterPhoto: find('hunter-main')?.photoPath ?? '',
  };
}
export function eligibleMembers(roster: BroadcastTeam | undefined, side: Side): TeamMember[] {
  if (!roster) return [];
  return (roster.members ?? editorMembers(roster)).filter(m => m.slot.startsWith(`${side}-`) && m.name.trim());
}

/** One name per line; order is four survivors, hunter, survivor reserve, hunter reserve, coach. */
export function applyRosterNames(roster: BroadcastTeam, text: string): BroadcastTeam {
  const lines = text.replace(/\r/g, '').trim().split('\n').map(s=>s.trim());
  if (lines.length > 8 || lines.some(s=>s.length>50)) throw new Error('ROSTER_PASTE_INVALID');
  return withMembers(roster, editorMembers(roster).map((m,i)=>i<lines.length ? {...m,name:lines[i]!}:m));
}
