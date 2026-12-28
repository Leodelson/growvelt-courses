// Accept only a small baseline JPEG with no extra metadata or trailing content.
export function validCover(value:unknown): value is string {
  if(typeof value!=="string"||value.length>32768||value.length%4||!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const data=atob(value);
  const b=(i:number)=>data.charCodeAt(i);
  const word=(i:number)=>b(i)*256+b(i+1);
  let frame=false;
  for(let i=2;i+4<data.length;){
    if(b(i)!==255)return false;
    const type=b(i+1), length=word(i+2);
    if(length<2||i+2+length>=data.length)return false;
    if(type===192){
      if(frame||length!==17||b(i+4)!==8||word(i+5)!==320||word(i+7)!==240||b(i+9)!==3)return false;
      frame=true;
    }else if(type===224){
      if(length!==16||data.slice(i+4,i+9)!=="JFIF\0")return false;
    }else if(type===218){
      if(!frame||length!==12)return false;
      for(let j=i+2+length;j<data.length;j++){
        if(b(j)!==255)continue;
        const marker=b(++j);
        if(marker===217)return j===data.length-1;
        if(marker!==0&&(marker<208||marker>215))return false;
      }
      return false;
    }else if(type!==219&&type!==196&&type!==221)return false;
    i+=2+length;
  }
  return false;
}
