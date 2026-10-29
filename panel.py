import asyncio, os
from playwright.async_api import async_playwright
async def run(p,w,h,name):
  b=await p.chromium.launch(headless=True); c=await b.new_context(viewport={"width":w,"height":h}); pg=await c.new_page()
  await pg.goto("http://localhost:8080"); await pg.evaluate("([k,v])=>localStorage.setItem(k,v)",[os.environ["LOVABLE_BROWSER_SUPABASE_STORAGE_KEY"],os.environ["LOVABLE_BROWSER_SUPABASE_SESSION_JSON"]])
  await pg.goto("http://localhost:8080/alquileres"); await pg.wait_for_timeout(6000)
  t=pg.get_by_text("Entregas sin firma RECIBÍ")
  print(name,"visible",await t.count())
  if await t.count():
    print(name,"botones antes",await pg.locator("button:has-text('N° ')").count())
    await pg.screenshot(path=f"{name}_1.png"); await t.click(); await pg.wait_for_timeout(500)
    print(name,"botones despues",await pg.locator("button:has-text('N° ')").count())
    print(name,"overflow",await pg.evaluate("document.documentElement.scrollWidth>window.innerWidth"))
    await pg.screenshot(path=f"{name}_2.png")
  await b.close()
async def main():
  async with async_playwright() as p:
    await run(p,390,844,"movil"); await run(p,1280,1800,"desk")
asyncio.run(main())
