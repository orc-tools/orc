export function span(className, parent) {
  const element = document.createElement('span');
  element.className = className;
  parent.append(element);
  return element;
}
