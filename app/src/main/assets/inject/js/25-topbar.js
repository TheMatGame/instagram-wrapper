/*
 * Barra superior nativa retirada: Inicio vuelve a usar la cabecera original de Instagram
 * (su "+" ofrece publicación e historia). Este archivo se puede borrar.
 * Solo limpia la regla que pudo quedar guardada en la caché de versiones anteriores.
 */
if (igw.cache.get('topSelector')) igw.cache.set('topSelector', undefined);
