import type { Metadata } from 'next'
import '../novadrop-v48.css'
import '../nova-classics-taxonomy-polish.css'
import { ClassicsCatalogView } from '@/components/classics/classics-catalog-view'
import { NovaHeader } from '@/components/shared/nova-header'
import { JsonLd } from '@/components/seo/json-ld'
import { getClassicsCatalog } from '@/lib/classics'
import { absoluteUrl } from '@/lib/site'

export const metadata:Metadata={
  title:'ArchiveNova Classics',
  description:'Public-domain classics, with authorship and source preserved, free to read on Archive Nova.',
  alternates:{canonical:'/classics'},
  openGraph:{title:'ArchiveNova Classics',description:'Public-domain classics to read for free.',url:'/classics'},
  robots:{index:true,follow:true},
}

export default async function ClassicsPage(){
  const books=await getClassicsCatalog()
  const jsonLd={
    '@context':'https://schema.org','@type':'CollectionPage',
    name:'ArchiveNova Classics',url:absoluteUrl('/classics'),
    hasPart:books.map(book=>({'@type':'Book',name:book.title,author:{'@type':'Person',name:book.author_name},url:absoluteUrl('/classics/'+encodeURIComponent(book.slug))}))
  }
  return <>
    <JsonLd value={jsonLd}/>
    <NovaHeader title="Classics"/>
    <ClassicsCatalogView books={books}/>
  </>
}
