import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

// Plantilla HTML de la web. Sin ella Expo ponía lang="en" y un <title> vacío: el lector de
// pantalla leía la app con voz inglesa y la pestaña no tenía nombre (H34). El título de cada
// pantalla lo pone _layout.tsx al navegar.
// headNodes y bodyNodes son los scripts y estilos de la app (expo-router 58): sin ellos la página
// se queda en blanco
export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return (
    <html {...htmlAttributes} lang="es">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <title>JOMIS</title>
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
