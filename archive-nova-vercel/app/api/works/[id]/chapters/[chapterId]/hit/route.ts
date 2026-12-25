import type { NextRequest } from 'next/server'
import { recordReadHit } from '@/lib/read-hit'
export async function POST(request:NextRequest,{params}:{params:Promise<{id:string;chapterId:string}>}){
  const {id,chapterId}=await params
  return recordReadHit(request,id,chapterId)
}
