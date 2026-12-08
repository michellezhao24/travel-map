import { albums } from './places.js';
import roster from './data/friends.json' with {type:'json'};
// 好友名单：在「记录旅行」和相册「朋友们」里都可以直接选。
export const friends=roster;
export const portraits=roster.map(friend=>friend.name);
export const portraitAvatar=name=>roster.find(friend=>friend.name===name)?.avatar ?? 'avatars/'+name+'.webp';
export const portraitPersona=name=>roster.find(friend=>friend.name===name)?.persona;
export function stationAlbum(id,journal={}){
  const originalPeople=(albums[id]?.friends ?? []).map(name=>({id:name,name,avatar:''}));
  const authors = [...originalPeople,...(journal.people ?? [])];
  const removedPeople = new Set(journal.removedPeople ?? []);
  const removed = new Set(journal.hidden ?? []);
  const photos=[...(journal.photos ?? [])].filter(photo=>!removed.has(photo.id));
  if(journal.photoOrder?.length){
    const rank=new Map(journal.photoOrder.map((id,index)=>[id,index]));
    // Stable sort keeps newly added, unranked photos in upload order.
    photos.sort((a,b)=>(rank.get(a.id) ?? Infinity)-(rank.get(b.id) ?? Infinity));
  }
  return {
    authors,
    people:authors.filter(person=>!removedPeople.has(person.id)),
    photos,
    comments:journal.comments ?? [],
  };
}
