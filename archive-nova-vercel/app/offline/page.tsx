import Link from 'next/link'
export default function OfflinePage(){
 return <main className="offline-page"><section><span>✦</span><p className="eyebrow">Modo offline</p><h1>Você está sem conexão.</h1><p>Leia as obras públicas que você salvou explicitamente. As cópias ficam disponíveis por até 24 horas. Seus rascunhos do Writer mantêm uma cópia local de segurança.</p><div><Link className="primary-button" href="/">Início</Link><a className="secondary-button" href="/offline-shell.html">Cópias salvas</a></div></section></main>
}
