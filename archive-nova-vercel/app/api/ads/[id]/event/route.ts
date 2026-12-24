import type { NextRequest } from 'next/server'
import { recordAdMetric } from '@/lib/ad-metric'

export async function POST(request:NextRequest,{params}:{params:Promise<{id:string}>}){
  const {id}=await params
  return recordAdMetric(request,id)
}
