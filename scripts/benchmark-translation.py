"""Run with a directory containing hy.gguf, gemma.gguf qwen.gguf and small.gguf, and the llama-completion path."""
import json, statistics, subprocess, sys, time
from pathlib import Path

cases=[
 ('de','en','Wie binde ich einen Palstek?'),
 ('en','de','How do I tie a bowline knot?'),
 ('de','en','Die Brücke ist gesperrt. Nehmen Sie den zweiten Weg links.'),
 ('es','en','¿Dónde está la estación de tren más cercana?'),
 ('en','es','The red bus leaves at 14:30 from platform 7.'),
 ('fr','en','Ne traversez pas la rivière. Le pont est à 300 mètres.'),
 ('en','fr','We need two rooms for three nights.'),
 ('ja','en','この電車は京都に行きますか？'),
 ('en','de','Can I charge this device with a 12 V battery?'),
 ('en','ja','Where is the nearest bus stop?')]
names=dict(de='German',en='English',es='Spanish',fr='French',ja='Japanese')
def prompt(model,a,b,text):
    s,t=names[a],names[b]
    if model=='hy':
        return f'<｜hy_User｜>Translate the following segment into {t}, without additional explanation.\n\n{text}<｜hy_Assistant｜>'
    if model=='gemma':
        return (f'<start_of_turn>user\nYou are a professional {s} ({a}) to {t} ({b}) translator. Your goal is to accurately convey the meaning and nuances of the original {s} text while adhering to {t} grammar, vocabulary, and cultural sensitivities.\n'
                f'Produce only the {t} translation, without any additional explanations or commentary. Please translate the following {s} text into {t}:\n\n\n{text}<end_of_turn>\n<start_of_turn>model\n')
    if model=='small':
        return f'<|im_start|>system\nTranslate from {s} into {t}. Return only the translation.<|im_end|>\n<|im_start|>user\n{text}<|im_end|>\n<|im_start|>assistant\n'
    return f'<|im_start|>system\nTranslate from {s} into {t}. Return only the translation. /no_think<|im_end|>\n<|im_start|>user\n{text}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n'

for model in sys.argv[3:] or ['hy','gemma','qwen','small']:
    weights=Path(sys.argv[1])/(model+'.gguf')
    times=[]
    for a,b,text in cases:
        start=time.monotonic()
        r=subprocess.run([sys.argv[2],'-m',str(weights),'--device','none','-ngl','0','-no-cnv','-t','4','-n','80','-c','1024','--temp','0','--no-display-prompt','-p',prompt(model,a,b,text)],capture_output=True,timeout=90)
        if r.returncode:
            print(r.stderr.decode(errors='replace')[-550:])
            break
        times.append(time.monotonic()-start)
        print(model,a,b,round(times[-1],2),json.dumps(r.stdout.decode().split('[end of text]')[0].strip(),ensure_ascii=False),flush=True)
    if times:
        print(model,weights.stat().st_size,'median seconds',round(statistics.median(times),2),flush=True)
