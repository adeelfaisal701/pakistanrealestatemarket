import { useEffect, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Button } from '@/components/ui/Button';
import type { CareFile } from '@/features/property-care/types';
import { Line } from './UI';
export function PhotoUpload({remaining,disabled,contextKey,canUpload,onUpload}: {remaining:number;disabled:boolean;contextKey:string;canUpload:()=>boolean;onUpload:(files:CareFile[])=>Promise<unknown>}) {
  const [error,setError] = useState(''), [selecting,setSelecting] = useState(false);
  const lifecycle=useRef({active:true,generation:0,contextKey});
  const canUploadNow=useRef(canUpload);
  useEffect(()=>{canUploadNow.current=canUpload;},[canUpload]);
  useEffect(()=>{
    lifecycle.current={active:true,generation:lifecycle.current.generation+1,contextKey};
    const generation=lifecycle.current.generation;
    void Promise.resolve().then(()=>{if(lifecycle.current.generation===generation){setSelecting(false);setError('');}});
    return()=>{if(lifecycle.current.generation===generation){lifecycle.current.active=false;lifecycle.current.generation++;}};
  },[contextKey]);
  async function choose() {
    if (selecting || disabled) return;
    const generation=lifecycle.current.generation;
    const current=()=>lifecycle.current.active&&lifecycle.current.generation===generation&&canUploadNow.current();
    setSelecting(true);setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsMultipleSelection:true,selectionLimit:Math.min(6,remaining),quality:1});
      if (!current() || result.canceled) return;
      const files = result.assets.map(asset=>{ if (!asset.mimeType || !['image/jpeg','image/png','image/webp'].includes(asset.mimeType) || !asset.fileSize || asset.fileSize > 10*1024*1024) throw new Error('Select JPEG, PNG or WebP photos up to 10 MB.');return {uri:asset.uri,name:asset.fileName ?? 'photo',type:asset.mimeType,size:asset.fileSize}; });
      if (current()) await onUpload(files);
    } catch(e) {if(current())setError(e instanceof Error?e.message:'Photo selection failed.');}
    finally {if(lifecycle.current.active&&lifecycle.current.generation===generation)setSelecting(false);}
  }
  return <>{error ? <Line>{error}</Line>:null}<Button label={`Select & upload private photos (${remaining} remaining)`} variant="outline" disabled={disabled||selecting||remaining<=0} onPress={()=>void choose()} /></>;
}
