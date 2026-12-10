# Question catalog provenance

The checked-in JSON files are the offline seed snapshots. Each prompt states its answer boundary, and each record carries reference URLs. The Python compiler groups factual records, drops equivalent/near-equivalent pools within categories, handles ambiguous aliases, and assigns the fixed rarity tiers. Its input directory contains the following files. The seed itself needs only the JSON files and does not access the network.

| Input | Source and scope |
| --- | --- |
| countries.json | [Countries](https://github.com/mledoze/countries/blob/master/countries.json), ODbL 1.0. The derived geography and language datasets carry the same database license. UN-member boundaries and classifications use the source's data conventions. |
| population.json | [World Bank 2023 population indicator](https://data.worldbank.org/indicator/SP.POP.TOTL), used with a small editorial list as a familiarity proxy. |
| pokemon_species.csv, pokemon_species_names.csv, pokemon.csv, pokemon_types.csv, types.csv, pokemon_abilities.csv, ability_names.csv | [PokéAPI](https://github.com/PokeAPI/pokeapi/tree/master/data/v2/csv), BSD-3-Clause project. English names and species, regular abilities, and default forms from Generations I–IX. No game art or descriptive text is included. |
| olympics.csv | [Olympic history](https://github.com/rgriff23/Olympic_history/blob/master/data/athlete_events.csv), checked against the [IOC results archive](https://www.olympics.com/en/olympic-games/olympic-results) as the reference for historical results. Gold medal pools specify the historical event and close in 2016. |
| oscar.csv | [AcademyAwards table](https://github.com/lupillow/AcademyAwards/blob/master/the_oscar_award.csv), with the [official Academy database](https://awardsdatabase.oscars.org/) as the reference. Questions use ceremony year. |
| nobel.csv | [Nobel Prize dataset](https://github.com/ggb/nobel-prize-dataset/blob/main/nobel-prizes.csv), derived from [Nobel Prize open data](https://www.nobelprize.org/about/developer-zone-2/). Only awards through 2019. |
| grammy.csv | [Grammy Analysis winners table](https://github.com/wrotecode/Grammy_analysis), with [Recording Academy awards](https://www.grammy.com/awards) as the reference. The compiler excludes ambiguous source columns, rescinded awards, and known extraction artifacts. |
| mammals.csv | [American Society of Mammalogists, Mammal Diversity Database v2.3](https://zenodo.org/records/17033774), CC BY 4.0. Pools use extant, non-domesticated species in the cited taxonomy. |
| moons.html | [NASA JPL Planetary Satellite Discovery Circumstances](https://ssd.jpl.nasa.gov/sats/discovery.html), filtering to formally named satellites in historical periods. |
| Ancient civilizations | Factual pools compiled from the Met, British Museum, Britannica and National Geographic references attached to each question. |

The rarity tiers are editorial estimates. The compiler uses documented proxies such as birth-era context, nomination counts, Olympic medal appearances, and familiarity lists. These values are independent of submissions from actual AbyssIQ players. Starting and completed dives retain their stored question version.
